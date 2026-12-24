import express from "express";
import { randomBytes } from "node:crypto";
import authMiddleware from "../middleware/authMiddleware.js";
import SocialAccount from "../models/SocialAccount.js";
import { SocialPublishError } from "../services/linkedinServices.js";
import {
  buildXAuthUrl,
  exchangeXCode,
  fetchXProfile,
} from "../services/xServices.js";
import {
  alignLoopbackOrigin,
  clearOAuthStateCookie,
  generatePkcePair,
  getAuthenticatedUserId,
  getOAuthCookieOptions,
  resolveBrowserOrHeaderUserId,
} from "../utils/oauthHelpers.js";
import { encryptToken } from "../utils/tokenEncryption.js";

const router = express.Router();
const X_STATE_COOKIE = "x_oauth_state";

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

// GET /api/x/login (supports Authorization header or ?token=<JWT> in browser)
router.get("/login", (req, res) => {
  const callbackUrl =
    process.env.X_CALLBACK_URL?.trim() || "http://localhost:5000/api/x/callback";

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
    const { codeVerifier, codeChallenge } = generatePkcePair();
    const authorizationUrl = buildXAuthUrl(state, codeChallenge);

    res.cookie(
      X_STATE_COOKIE,
      JSON.stringify({ state, codeVerifier, userId }),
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
    const { status, message } = extractRouteError(err, "Failed to start X OAuth");
    res.status(status).json({ success: false, message });
  }
});

// GET /api/x/callback
router.get("/callback", async (req, res) => {
  const code = typeof req.query.code === "string" ? req.query.code : "";
  const state = typeof req.query.state === "string" ? req.query.state : "";
  const oauthError = typeof req.query.error === "string" ? req.query.error : "";

  const rawCookie = req.signedCookies?.[X_STATE_COOKIE];
  clearOAuthStateCookie(res, X_STATE_COOKIE);

  if (oauthError) {
    res.status(400).json({
      success: false,
      message: `X authorization canceled or denied: ${oauthError}`,
    });
    return;
  }

  if (!rawCookie || !code || !state) {
    res.status(400).json({
      success: false,
      message: "X OAuth state cookie is missing or invalid",
    });
    return;
  }

  let parsed: { state?: string; codeVerifier?: string; userId?: string };
  try {
    parsed = JSON.parse(rawCookie);
  } catch {
    res.status(400).json({
      success: false,
      message: "Invalid X OAuth state cookie payload",
    });
    return;
  }

  if (
    !parsed.state ||
    parsed.state !== state ||
    !parsed.codeVerifier ||
    !parsed.userId
  ) {
    res.status(400).json({
      success: false,
      message: "X OAuth state mismatch",
    });
    return;
  }

  try {
    const tokenData = await exchangeXCode(code, parsed.codeVerifier);
    const profile = await fetchXProfile(tokenData.access_token);

    const tokenExpiresAt = tokenData.expires_in
      ? new Date(Date.now() + tokenData.expires_in * 1000)
      : null;

    const account = await SocialAccount.findOneAndUpdate(
      { userId: parsed.userId, platform: "x" },
      {
        userId: parsed.userId,
        platform: "x",
        platformUserId: profile.id,
        platformUsername: profile.username,
        displayName: profile.name,
        accessToken: encryptToken(tokenData.access_token),
        refreshToken: tokenData.refresh_token
          ? encryptToken(tokenData.refresh_token)
          : null,
        tokenExpiresAt,
        scope: tokenData.scope || null,
        connectionStatus: "connected",
      },
      { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
    );

    res.status(200).json({
      success: true,
      message: "X account connected successfully!",
      x: {
        connected: true,
        connectionStatus: account.connectionStatus,
        platformUserId: account.platformUserId,
        platformUsername: account.platformUsername,
        displayName: account.displayName,
        tokenExpiresAt: account.tokenExpiresAt,
      },
    });
  } catch (err: unknown) {
    const { status, message } = extractRouteError(err, "X OAuth callback failed");
    res.status(status).json({ success: false, message });
  }
});

// GET /api/x/status
router.get("/status", authMiddleware, async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  if (!userId) {
    res.status(401).json({ success: false, message: "Please login first" });
    return;
  }

  const account = await SocialAccount.findOne({ userId, platform: "x" });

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
    platformUsername: account.platformUsername,
    displayName: account.displayName,
    tokenExpiresAt: account.tokenExpiresAt,
  });
});

// DELETE /api/x/disconnect
router.delete("/disconnect", authMiddleware, async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  if (!userId) {
    res.status(401).json({ success: false, message: "Please login first" });
    return;
  }

  await SocialAccount.findOneAndDelete({ userId, platform: "x" });

  res.status(200).json({
    success: true,
    message: "X account disconnected and tokens removed.",
  });
});

export default router;
