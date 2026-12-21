import {
  encryptToken,
  decryptToken,
} from "../utils/tokenEncryption.js";
import express from "express";
import type { Request, Response } from "express";
import { randomBytes } from "crypto";

import User from "../models/User.js";
import authMiddleware from "../middleware/authMiddleware.js";
import {
  GitHubApiError,
  fetchRepositoryActivity,
  getUserGithubAccessToken,
} from "../services/githubService.js";

interface GitHubTokenResponse {
  access_token?: string;
  token_type?: string;
  scope?: string;
  error?: string;
  error_description?: string;
}

interface GitHubUserResponse {
  id: number;
  login: string;
  name: string | null;
  avatar_url: string;
}

const router = express.Router();

// GitHub Login API
router.get("/login", authMiddleware, (req, res) => {
  const clientId = process.env.GITHUB_CLIENT_ID;

  if (!clientId) {
    return res.status(500).json({
      success: false,
      message: "GitHub Client ID is missing",
    });
  }

  const userId = (req as any).user.userId;

  if (!userId) {
    return res.status(401).json({
      success: false,
      message: "User authentication failed",
    });
  }

  // Generate a random OAuth state
  const state = randomBytes(32).toString("hex");

  // Store state and DevVista user ID in a signed cookie
  res.cookie("github_oauth_state", `${state}:${userId}`, {
    signed: true,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 10 * 60 * 1000,
  });

  const githubURL = new URL(
    "https://github.com/login/oauth/authorize"
  );

  githubURL.searchParams.append("client_id", clientId);
  githubURL.searchParams.append(
    "redirect_uri",
    "http://localhost:5000/api/github/callback"
  );
  githubURL.searchParams.append("scope", "read:user repo");
  githubURL.searchParams.append("state", state);

  return res.status(200).json({
    success: true,
    authorizationUrl: githubURL.toString(),
  });
});

// GitHub Callback API
router.get("/callback", async (req: Request, res: Response) => {
  try {
    const { code, state, error } = req.query;

    // Handle authorization denial
    if (error) {
      res.clearCookie("github_oauth_state");

      return res.status(400).json({
        success: false,
        message: "GitHub authorization was denied",
      });
    }

    // Validate callback parameters
    if (typeof code !== "string" || typeof state !== "string") {
      res.clearCookie("github_oauth_state");

      return res.status(400).json({
        success: false,
        message: "Authorization code or state is missing",
      });
    }

    // Read signed OAuth cookie
    const savedState = req.signedCookies.github_oauth_state;

    if (typeof savedState !== "string") {
      res.clearCookie("github_oauth_state");

      return res.status(400).json({
        success: false,
        message: "OAuth state cookie is missing or invalid",
      });
    }

    const [originalState, userId] = savedState.split(":");

    // Verify OAuth state
    if (state !== originalState || !userId) {
      res.clearCookie("github_oauth_state");

      return res.status(400).json({
        success: false,
        message: "Invalid OAuth state",
      });
    }

    // Exchange authorization code for access token
    const tokenResponse = await fetch(
      "https://github.com/login/oauth/access_token",
      {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          client_id: process.env.GITHUB_CLIENT_ID,
          client_secret: process.env.GITHUB_CLIENT_SECRET,
          code,
        }),
      }
    );

    const tokenData =
      (await tokenResponse.json()) as GitHubTokenResponse;

    if (!tokenResponse.ok || !tokenData.access_token) {
      res.clearCookie("github_oauth_state");

      return res.status(400).json({
        success: false,
        message:
          tokenData.error_description ||
          "Failed to obtain GitHub access token",
      });
    }

    // Fetch GitHub user profile
    const githubResponse = await fetch(
      "https://api.github.com/user",
      {
        headers: {
          Authorization: `Bearer ${tokenData.access_token}`,
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
        },
      }
    );

    const githubUser =
      (await githubResponse.json()) as GitHubUserResponse;

    if (
      !githubResponse.ok ||
      !githubUser.id ||
      !githubUser.login
    ) {
      res.clearCookie("github_oauth_state");

      return res.status(400).json({
        success: false,
        message: "Failed to fetch valid GitHub profile",
      });
    }

    // Check whether another DevVista user has connected this account
    const existingGithubUser = await User.findOne({
      githubId: githubUser.id,
      _id: { $ne: userId },
    });

    if (existingGithubUser) {
      res.clearCookie("github_oauth_state");

      return res.status(409).json({
        success: false,
        message:
          "This GitHub account is already connected to another DevVista account",
      });
    }

    // Find the DevVista user
    const user = await User.findById(userId).select(
      "+githubAccessToken"
    );

    if (!user) {
      res.clearCookie("github_oauth_state");

      return res.status(404).json({
        success: false,
        message: "DevVista user not found",
      });
    }

    // Save GitHub account details
    user.githubId = githubUser.id;
    user.githubUsername = githubUser.login;
    user.githubAccessToken = encryptToken(tokenData.access_token);

    await user.save();

    // Clear OAuth cookie after successful connection
    res.clearCookie("github_oauth_state");

    return res.status(200).json({
      success: true,
      message: "GitHub account connected successfully!",
      github: {
        id: githubUser.id,
        username: githubUser.login,
        name: githubUser.name,
        avatar: githubUser.avatar_url,
      },
    });
  } catch (error) {
    console.error("GitHub callback error:", error);

    res.clearCookie("github_oauth_state");

    return res.status(500).json({
      success: false,
      message: "Something went wrong during GitHub authorization",
    });
  }
});

// Fetch GitHub repositories
router.get("/repositories", authMiddleware, async (req, res) => {
  try {
    const userId = (req as any).user.userId;

    // Find the logged-in DevVista user
    const user = await User.findById(userId).select(
      "+githubAccessToken"
    );

    if (!user || !user.githubAccessToken) {
      return res.status(400).json({
        success: false,
        message: "Please connect your GitHub account first",
      });
    }

    // Decrypt GitHub access token
    const accessToken = decryptToken(user.githubAccessToken);

    // Fetch repositories from GitHub
    const githubResponse = await fetch(
      "https://api.github.com/user/repos?sort=updated&direction=desc&per_page=100&type=owner",
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
        },
      }
    );

    if (!githubResponse.ok) {
      return res.status(githubResponse.status).json({
        success: false,
        message: "Unable to fetch GitHub repositories",
      });
    }

    const repositories = (await githubResponse.json()) as any[];

    const formattedRepositories = repositories.map((repo) => ({
      id: repo.id,
      name: repo.name,
      fullName: repo.full_name,
      description: repo.description,
      url: repo.html_url,
      language: repo.language,
      isPrivate: repo.private,
      isFork: repo.fork,
      stars: repo.stargazers_count,
      updatedAt: repo.updated_at,
    }));

    return res.status(200).json({
      success: true,
      count: formattedRepositories.length,
      repositories: formattedRepositories,
    });
  } catch (error) {
    console.error("GitHub repositories error:", error);

    return res.status(500).json({
      success: false,
      message: "Something went wrong while fetching repositories",
    });
  }
});

// Fetch GitHub repository activity (metadata, languages, recent commits)
router.get(
  "/repositories/:owner/:repo/activity",
  authMiddleware,
  async (req, res) => {
    try {
      const userId = (req as any).user?.userId;

      if (!userId) {
        return res.status(401).json({
          success: false,
          message: "User authentication failed",
        });
      }

      const { owner, repo } = req.params;
      const validSegment = /^[A-Za-z0-9._-]+$/;

      if (
        typeof owner !== "string" ||
        typeof repo !== "string" ||
        !validSegment.test(owner) ||
        !validSegment.test(repo)
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid repository owner or name",
        });
      }

      const accessToken = await getUserGithubAccessToken(userId);
      const activity = await fetchRepositoryActivity(accessToken, owner, repo);

      return res.status(200).json({
        success: true,
        message: "GitHub repository activity fetched successfully",
        activity,
      });
    } catch (error) {
      if (error instanceof GitHubApiError) {
        return res.status(error.status).json({
          success: false,
          message: error.message,
          reconnectRequired: error.reconnectRequired,
        });
      }

      console.error("GitHub repository activity error:", error);

      return res.status(500).json({
        success: false,
        message: "Something went wrong while fetching repository activity",
      });
    }
  }
);

export default router;
