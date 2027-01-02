
import express from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { createHash, randomBytes } from "node:crypto";
import User from "../models/User.js";
import authMiddleware from "../middleware/authMiddleware.js";
import {
  isSmtpConfigured,
  sendPasswordResetEmail,
} from "../services/emailService.js";

const router = express.Router();

const RESET_TOKEN_TTL_MS = 15 * 60 * 1000;

const hashResetToken = (token: string): string =>
  createHash("sha256").update(token).digest("hex");

const getFrontendBaseUrl = (): string =>
  process.env.FRONTEND_URL?.trim().replace(/\/+$/, "") ||
  "http://localhost:5173";

const EMAIL_REGEX =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

const isValidEmail = (email: string): boolean => {
  if (!email || email.length > 254 || email.includes("..")) return false;
  if (!EMAIL_REGEX.test(email)) return false;
  const domain = email.split("@")[1] ?? "";
  const tld = domain.split(".").pop() ?? "";
  return tld.length >= 2 && /^[a-zA-Z]+$/.test(tld);
};

// Register API
router.post("/register", async (req, res) => {
  try {
    const { name, email, password } = req.body ?? {};

    if (
      typeof name !== "string" ||
      typeof email !== "string" ||
      typeof password !== "string" ||
      !name.trim() ||
      !email.trim() ||
      !password
    ) {
      return res.status(400).json({
        success: false,
        message: "Please provide name, email and password",
      });
    }

    const trimmedName = name.trim();
    if (trimmedName.length < 2 || trimmedName.length > 80 || !/[a-zA-Z]/.test(trimmedName)) {
      return res.status(400).json({
        success: false,
        message: "Full name must be 2–80 characters and contain letters",
      });
    }

    const normalizedEmail = email.toLowerCase().trim();
    if (!isValidEmail(normalizedEmail)) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid email address",
      });
    }

    if (password.length < 8 || password.length > 72) {
      return res.status(400).json({
        success: false,
        message: "Password must be between 8 and 72 characters",
      });
    }

    if (!/[a-zA-Z]/.test(password) || !/\d/.test(password)) {
      return res.status(400).json({
        success: false,
        message: "Password must include at least one letter and one number",
      });
    }

    const existingUser = await User.findOne({
      email: normalizedEmail,
    });

    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: "Email is already registered",
      });
    }

    const hashedPassword = await bcrypt.hash(password, 10);

    const newUser = new User({
      name: trimmedName,
      email: normalizedEmail,
      password: hashedPassword,
    });

    await newUser.save();

    return res.status(201).json({
      success: true,
      message: "User registered successfully!",
      user: {
        id: newUser._id,
        name: newUser.name,
        email: newUser.email,
      },
    });
  } catch (error) {
    console.error("Registration error:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
});

// Login API
router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body ?? {};

    if (
      typeof email !== "string" ||
      typeof password !== "string" ||
      !email.trim() ||
      !password
    ) {
      return res.status(400).json({
        success: false,
        message: "Please provide email and password",
      });
    }

    const normalizedEmail = email.toLowerCase().trim();
    if (!isValidEmail(normalizedEmail)) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid email address",
      });
    }

    const user = await User.findOne({
      email: normalizedEmail,
    });

    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password",
      });
    }

    const isPasswordValid = await bcrypt.compare(
      password,
      user.password
    );

    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password",
      });
    }

    // Generate JWT token
    const token = jwt.sign(
      { userId: user._id.toString() },
      process.env.JWT_SECRET as string,
      { expiresIn: "1d" }
    );

    return res.status(200).json({
      success: true,
      message: "Login successful!",
      token: token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
      },
    });
  } catch (error) {
    console.error("Login error:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
});

// Protected profile API
router.get("/profile", authMiddleware, async (req, res) => {
  try {
    const userId = (req as any).user?.userId;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "User authentication failed",
      });
    }

    const user = await User.findById(userId).select(
      "name email githubId githubUsername githubPrivateReposApproved githubOAuthScope"
    );

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Profile retrieved successfully",
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        githubUsername: user.githubUsername ?? null,
        isGithubConnected: Boolean(user.githubId),
        githubPrivateReposApproved: Boolean(user.githubPrivateReposApproved),
        githubOAuthScope: user.githubOAuthScope ?? null,
      },
    });
  } catch (error) {
    console.error("Get profile error:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
});

// Forgot Password — generates a real 15-min one-time reset token (SHA-256 hashed in MongoDB)
router.post("/forgot-password", async (req, res) => {
  try {
    const { email } = req.body ?? {};

    if (typeof email !== "string" || !email.trim()) {
      return res.status(400).json({
        success: false,
        message: "Please provide your email address",
      });
    }

    const normalizedEmail = email.toLowerCase().trim();
    if (!isValidEmail(normalizedEmail)) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid email address",
      });
    }

    const user = await User.findOne({ email: normalizedEmail }).select(
      "+resetPasswordTokenHash +resetPasswordExpiresAt"
    );

    const smtpConfigured = isSmtpConfigured();

    if (user) {
      const rawToken = randomBytes(32).toString("hex");
      user.resetPasswordTokenHash = hashResetToken(rawToken);
      user.resetPasswordExpiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);
      await user.save();

      const resetUrl = `${getFrontendBaseUrl()}/reset-password?token=${rawToken}`;

      if (smtpConfigured) {
        try {
          await sendPasswordResetEmail(normalizedEmail, resetUrl);
        } catch (mailError) {
          console.error("Password reset SMTP delivery error:", mailError);
          // Clear token since delivery failed so stale tokens aren't left around
          user.resetPasswordTokenHash = null;
          user.resetPasswordExpiresAt = null;
          await user.save();

          return res.status(502).json({
            success: false,
            emailDeliveryConfigured: true,
            emailSent: false,
            message:
              "Password reset email could not be sent right now. Please verify SMTP settings or try again later.",
          });
        }
      } else if (process.env.NODE_ENV !== "production") {
        console.log("========================================");
        console.log("DevVista Password Reset Link (expires in 15 min):");
        console.log(`Account: ${normalizedEmail}`);
        console.log(resetUrl);
        console.log("========================================");
      }
    }

    // Never reveal whether the email exists in the database
    return res.status(200).json({
      success: true,
      emailDeliveryConfigured: smtpConfigured,
      emailSent: smtpConfigured,
      message: smtpConfigured
        ? "If an account exists for that email, a password reset link has been sent."
        : "If an account exists for that email, a 15-minute reset link has been generated. Since SMTP email delivery is not configured in this local environment, copy the link printed in the backend server terminal.",
    });
  } catch (error) {
    console.error("Forgot password error:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
});

// Reset Password — validates SHA-256 token + expiry and updates bcrypt password hash
router.post("/reset-password", async (req, res) => {
  try {
    const { token, password } = req.body ?? {};

    if (typeof token !== "string" || !token.trim()) {
      return res.status(400).json({
        success: false,
        message: "Password reset token is required",
      });
    }

    if (typeof password !== "string" || password.length < 8 || password.length > 72) {
      return res.status(400).json({
        success: false,
        message: "Password must be between 8 and 72 characters",
      });
    }

    if (!/[a-zA-Z]/.test(password) || !/\d/.test(password)) {
      return res.status(400).json({
        success: false,
        message: "Password must include at least one letter and one number",
      });
    }

    const tokenHash = hashResetToken(token.trim());
    const hashedPassword = await bcrypt.hash(password, 10);

    // Atomic single-use lookup + clear so concurrent requests cannot reuse the same token
    const user = await User.findOneAndUpdate(
      {
        resetPasswordTokenHash: tokenHash,
        resetPasswordExpiresAt: { $gt: new Date() },
      },
      {
        $set: {
          password: hashedPassword,
          resetPasswordTokenHash: null,
          resetPasswordExpiresAt: null,
        },
      },
      { returnDocument: "after" }
    ).select("+resetPasswordTokenHash +resetPasswordExpiresAt");

    if (!user) {
      return res.status(400).json({
        success: false,
        message:
          "This password reset link is invalid or has expired. Please request a new one.",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Password updated successfully! You can now sign in.",
    });
  } catch (error) {
    console.error("Reset password error:", error);

    return res.status(500).json({
      success: false,
      message: "Internal server error",
    });
  }
});

export default router;
