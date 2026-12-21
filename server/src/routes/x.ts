import express from "express";
import { randomBytes } from "node:crypto";
import authMiddleware from "../middleware/authMiddleware.js";
import SocialAccount from "../models/SocialAccount.js";
import {
  buildLinkedInAuthUrl,
  exchangeLinkedInCode,
  fetchLinkedInProfile,
  SocialPublishError,
} from "../services/linkedinServices.js";
import {
  alignLoopbackOrigin,
  clearOAuthStateCookie,
  getAuthenticatedUserId,
  getOAuthCookieOptions,
  resolveBrowserOrHeaderUserId,
} from "../utils/oauthHelpers.js";
import { encryptToken } from "../utils/tokenEncryption.js";

const router = express.Router();
const LINKEDIN_STATE_COOKIE = "linkedin_oauth_state";

const extractRouteError = (
  err: unknown,
  fallbackMessage: string
): { status: number; message: string } => {
  if (err instanceof SocialPublishError) {
    return { status: err.status, message: err.message };
  }
  if (err instanceof Error) {
    return { status: 500, message: err.message };
  }
  return { status: 500, message: fallbackMessage };
};

// GET /api/linkedin/login (supports Authorization header or ?token=<JWT> in browser)
router.get("/login", (req, res) => {
  const callbackUrl =
    process.env.LINKEDIN_CALLBACK_URL?.trim() ||
    "http://localhost:5000/api/linkedin/callback";

  if (alignLoopbackOrigin(req, res, callbackUrl)) return;

  const userId = resolveBrowserOrHeaderUserId(req);
  if (!userId) {
    res.status(401).json({
      success: false,
      message: "Please login first (provide Bearer token or ?token=<JWT>)",
    });
    return;
  }

  try {
    const state = randomBytes(24).toString("hex");
    const authorizationUrl = buildLinkedInAuthUrl(state);

    res.cookie(
      LINKEDIN_STATE_COOKIE,
      JSON.stringify({ state, userId }),
      getOAuthCookieOptions()
    );

    if (typeof req.query.token === "string" || req.query.redirect === "true") {
      res.redirect(authorizationUrl);
      return;
    }

    res.status(200).json({
      success: true,
      authorizationUrl,
    });
  } catch (err: unknown) {
    const { status, message } = extractRouteError(
      err,
      "Failed to start LinkedIn OAuth"
    );
    res.status(status).json({ success: false, message });
  }
});

// GET /api/linkedin/callback
router.get("/callback", async (req, res) => {
  const code = typeof req.query.code === "string" ? req.query.code : "";
  const state = typeof req.query.state === "string" ? req.query.state : "";
  const oauthError = typeof req.query.error === "string" ? req.query.error : "";

  const rawCookie = req.signedCookies?.[LINKEDIN_STATE_COOKIE];
  clearOAuthStateCookie(res, LINKEDIN_STATE_COOKIE);

  if (oauthError) {
    res.status(400).json({
      success: false,
      message: `LinkedIn authorization canceled or denied: ${oauthError}`,
    });
    return;
  }

  if (!rawCookie || !code || !state) {
    res.status(400).json({
      success: false,
      message: "LinkedIn OAuth state cookie is missing or invalid",
    });
    return;
  }

  let parsedState: { state?: string; userId?: string };
  try {
    parsedState = JSON.parse(rawCookie);
  } catch {
    res.status(400).json({
      success: false,
      message: "Invalid LinkedIn OAuth state cookie payload",
    });
    return;
  }

  if (!parsedState.state || parsedState.state !== state || !parsedState.userId) {
    res.status(400).json({
      success: false,
      message: "LinkedIn OAuth state mismatch",
    });
    return;
  }

  try {
    const tokenData = await exchangeLinkedInCode(code);
    const profile = await fetchLinkedInProfile(tokenData.access_token);

    const tokenExpiresAt = tokenData.expires_in
      ? new Date(Date.now() + tokenData.expires_in * 1000)
      : null;

    const account = await SocialAccount.findOneAndUpdate(
      { userId: parsedState.userId, platform: "linkedin" },
      {
        userId: parsedState.userId,
        platform: "linkedin",
        platformUserId: profile.sub,
        platformUsername: profile.email || null,
        displayName: profile.name || "LinkedIn Member",
        accessToken: encryptToken(tokenData.access_token),
        refreshToken: tokenData.refresh_token
          ? encryptToken(tokenData.refresh_token)
          : null,
        tokenExpiresAt,
        scope: tokenData.scope || "openid profile w_member_social",
        connectionStatus: "connected",
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );

    res.status(200).json({
      success: true,
      message: "LinkedIn account connected successfully!",
      linkedin: {
        connected: true,
        connectionStatus: account.connectionStatus,
        platformUserId: account.platformUserId,
        displayName: account.displayName,
        tokenExpiresAt: account.tokenExpiresAt,
      },
    });
  } catch (err: unknown) {
    const { status, message } = extractRouteError(
      err,
      "LinkedIn OAuth callback failed"
    );
    res.status(status).json({ success: false, message });
  }
});

// GET /api/linkedin/status
router.get("/status", authMiddleware, async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  if (!userId) {
    res.status(401).json({ success: false, message: "Please login first" });
    return;
  }

  const account = await SocialAccount.findOne({
    userId,
    platform: "linkedin",
  });

  if (!account) {
    res.status(200).json({
      success: true,
      connected: false,
      connectionStatus: "disconnected",
    });
    return;
  }

  res.status(200).json({
    success: true,
    connected: account.connectionStatus === "connected",
    connectionStatus: account.connectionStatus,
    platformUserId: account.platformUserId,
    displayName: account.displayName,
    tokenExpiresAt: account.tokenExpiresAt,
  });
});

// DELETE /api/linkedin/disconnect
router.delete("/disconnect", authMiddleware, async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  if (!userId) {
    res.status(401).json({ success: false, message: "Please login first" });
    return;
  }

  await SocialAccount.findOneAndDelete({ userId, platform: "linkedin" });

  res.status(200).json({
    success: true,
    message: "LinkedIn account disconnected and tokens removed.",
  });
});

export default router;
