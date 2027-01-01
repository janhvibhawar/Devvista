import {
  encryptToken,
  decryptToken,
} from "../utils/tokenEncryption.js";
import express from "express";
import type { CookieOptions, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { randomBytes } from "node:crypto";

import User from "../models/User.js";
import Project from "../models/Project.js";
import authMiddleware from "../middleware/authMiddleware.js";
import {
  GitHubApiError,
  fetchRepositoryActivity,
  fetchUserContributions,
  getUserGithubAccessToken,
  type ContributionDay,
} from "../services/githubService.js";
import { redirectToConnect } from "../utils/oauthHelpers.js";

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

const OAUTH_STATE_COOKIE = "github_oauth_state";

const getGithubCallbackUrl = (): string => {
  return (
    process.env.GITHUB_CALLBACK_URL?.trim() ||
    "http://localhost:5000/api/github/callback"
  );
};

const getOAuthCookieOptions = (): CookieOptions => ({
  signed: true,
  httpOnly: true,
  sameSite: "lax",
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: 10 * 60 * 1000,
});

const clearOAuthStateCookie = (res: Response): void => {
  const { maxAge: _maxAge, ...clearOptions } = getOAuthCookieOptions();
  res.clearCookie(OAUTH_STATE_COOKIE, clearOptions);
};

const extractUserIdFromLoginRequest = (req: Request): string | null => {
  const authHeader = req.headers.authorization;
  const headerToken =
    authHeader && authHeader.startsWith("Bearer ")
      ? authHeader.split(" ")[1]
      : undefined;
  const queryToken =
    typeof req.query.token === "string" && req.query.token.trim()
      ? req.query.token.trim()
      : undefined;

  const token = headerToken || queryToken;
  if (!token) {
    return null;
  }

  const decoded = jwt.verify(token, process.env.JWT_SECRET as string);
  if (
    typeof decoded === "object" &&
    decoded !== null &&
    "userId" in decoded &&
    typeof (decoded as { userId?: unknown }).userId === "string"
  ) {
    return (decoded as { userId: string }).userId;
  }

  return null;
};

// GitHub Login API (supports Authorization header or ?token=<JWT> browser redirect)
router.get("/login", (req: Request, res: Response) => {
  const clientId = process.env.GITHUB_CLIENT_ID;

  if (!clientId) {
    return res.status(500).json({
      success: false,
      message: "GitHub Client ID is missing",
    });
  }

  let userId: string | null = null;
  try {
    userId = extractUserIdFromLoginRequest(req);
  } catch {
    return res.status(401).json({
      success: false,
      message: "Invalid or expired token",
    });
  }

  if (!userId) {
    return res.status(401).json({
      success: false,
      message: "Please login first",
    });
  }

  const callbackUrl = getGithubCallbackUrl();
  const parsedCallback = new URL(callbackUrl);
  const requestHost = req.get("host");
  const isLoopback = (hostname: string): boolean =>
    hostname === "localhost" || hostname === "127.0.0.1";

  // Ensure cookie host matches callback host when switching between localhost and 127.0.0.1
  if (
    requestHost &&
    requestHost !== parsedCallback.host &&
    isLoopback(req.hostname) &&
    isLoopback(parsedCallback.hostname)
  ) {
    return res.redirect(`${parsedCallback.origin}${req.originalUrl}`);
  }

  // Public repositories ONLY by default; private repos require explicit user opt-in
  const includePrivate = req.query.includePrivate === "true";
  const requestedMode = includePrivate ? "private" : "public";
  const requestedScope = includePrivate
    ? "read:user repo"
    : "read:user public_repo";

  // Generate a random OAuth state
  const state = randomBytes(32).toString("hex");

  // Store state, DevVista user ID, and requested access mode in a signed HTTP-only cookie
  res.cookie(
    OAUTH_STATE_COOKIE,
    `${state}:${userId}:${requestedMode}`,
    getOAuthCookieOptions()
  );

  const githubURL = new URL("https://github.com/login/oauth/authorize");

  githubURL.searchParams.append("client_id", clientId);
  githubURL.searchParams.append("redirect_uri", callbackUrl);
  githubURL.searchParams.append("scope", requestedScope);
  githubURL.searchParams.append("state", state);

  const shouldRedirect =
    typeof req.query.token === "string" || req.query.redirect === "true";

  if (shouldRedirect) {
    return res.redirect(githubURL.toString());
  }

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
      clearOAuthStateCookie(res);

      return redirectToConnect(res, {
        oauthError: "github",
        message: "GitHub authorization was denied",
      });
    }

    // Validate callback parameters
    if (typeof code !== "string" || typeof state !== "string") {
      clearOAuthStateCookie(res);

      return redirectToConnect(res, {
        oauthError: "github",
        message: "Authorization code or state is missing",
      });
    }

    // Read signed OAuth cookie
    const savedState = req.signedCookies?.[OAUTH_STATE_COOKIE];

    if (typeof savedState !== "string") {
      clearOAuthStateCookie(res);

      return redirectToConnect(res, {
        oauthError: "github",
        message: "OAuth state cookie is missing or invalid",
      });
    }

    const [originalState, userId, requestedMode] = savedState.split(":");

    // Verify OAuth state
    if (state !== originalState || !userId) {
      clearOAuthStateCookie(res);

      return redirectToConnect(res, {
        oauthError: "github",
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
          redirect_uri: getGithubCallbackUrl(),
        }),
      }
    );

    const tokenData =
      (await tokenResponse.json()) as GitHubTokenResponse;

    if (!tokenResponse.ok || !tokenData.access_token) {
      clearOAuthStateCookie(res);

      return redirectToConnect(res, {
        oauthError: "github",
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
      clearOAuthStateCookie(res);

      return redirectToConnect(res, {
        oauthError: "github",
        message: "Failed to fetch valid GitHub profile",
      });
    }

    // Check whether another DevVista user has connected this account
    const existingGithubUser = await User.findOne({
      githubId: githubUser.id,
      _id: { $ne: userId },
    });

    if (existingGithubUser) {
      clearOAuthStateCookie(res);

      return redirectToConnect(res, {
        oauthError: "github",
        message:
          "This GitHub account is already connected to another DevVista account",
      });
    }

    // Find the DevVista user
    const user = await User.findById(userId).select(
      "+githubAccessToken"
    );

    if (!user) {
      clearOAuthStateCookie(res);

      return redirectToConnect(res, {
        oauthError: "github",
        message: "DevVista user not found",
      });
    }

    // Track real granted scope so private repos stay strictly opt-in
    const grantedScope =
      typeof tokenData.scope === "string" && tokenData.scope.trim()
        ? tokenData.scope.trim()
        : requestedMode === "private"
          ? "read:user repo"
          : "read:user public_repo";
    const grantedScopesList = grantedScope
      .split(/[\s,]+/)
      .map((item) => item.trim());
    const hasPrivateScope =
      requestedMode === "private" && grantedScopesList.includes("repo");

    // Save GitHub account details
    user.githubId = githubUser.id;
    user.githubUsername = githubUser.login;
    user.githubAccessToken = encryptToken(tokenData.access_token);
    user.githubOAuthScope = grantedScope;
    user.githubPrivateReposApproved = hasPrivateScope;

    await user.save();

    // Clear OAuth cookie after successful connection
    clearOAuthStateCookie(res);

    return redirectToConnect(res, {
      connected: "github",
      handle: githubUser.login,
      privateAccess: hasPrivateScope ? "true" : "false",
    });
  } catch (error) {
    console.error("GitHub callback error:", error);

    clearOAuthStateCookie(res);

    return redirectToConnect(res, {
      oauthError: "github",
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
      if (githubResponse.status === 401) {
        return res.status(400).json({
          success: false,
          reconnectRequired: true,
          message:
            "Your GitHub connection has expired or been revoked. Please reconnect your GitHub account.",
        });
      }

      return res.status(githubResponse.status).json({
        success: false,
        message: "Unable to fetch GitHub repositories",
      });
    }

    const repositories = (await githubResponse.json()) as any[];
    const allowPrivate = Boolean(user.githubPrivateReposApproved);

    // Enforce user's consent: filter out private repos unless explicitly approved
    const visibleRepositories = allowPrivate
      ? repositories
      : repositories.filter((repo) => !repo.private);

    const formattedRepositories = visibleRepositories.map((repo) => ({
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
      privateAccessEnabled: allowPrivate,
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

// Disconnect GitHub account and remove encrypted access token
router.delete("/disconnect", authMiddleware, async (req, res) => {
  try {
    const userId = (req as any).user?.userId;
    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Please login first",
      });
    }

    const updatedUser = await User.findByIdAndUpdate(
      userId,
      {
        $unset: {
          githubId: 1,
          githubUsername: 1,
          githubAccessToken: 1,
        },
        $set: {
          githubPrivateReposApproved: false,
          githubOAuthScope: null,
        },
      },
      { returnDocument: "after" }
    );

    if (!updatedUser) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "GitHub account disconnected and encrypted token removed.",
    });
  } catch (error) {
    console.error("GitHub disconnect error:", error);
    return res.status(500).json({
      success: false,
      message: "Something went wrong while disconnecting GitHub",
    });
  }
});

// Helper: build a real contribution grid from cached Project.recentCommits dates
const buildWeeksFromCachedCommits = async (
  userId: string
): Promise<{ totalContributions: number; weeks: ContributionDay[][] }> => {
  const projects = await Project.find({ userId }).select("recentCommits");
  const countsByDate = new Map<string, number>();

  for (const project of projects) {
    for (const commit of project.recentCommits ?? []) {
      const d = new Date(commit.date);
      if (Number.isNaN(d.getTime())) continue;
      const key = d.toISOString().slice(0, 10);
      countsByDate.set(key, (countsByDate.get(key) ?? 0) + 1);
    }
  }

  const today = new Date();
  today.setUTCHours(0, 0, 0, 0);
  // Show trailing 26 weeks aligned to Sunday for a crisp, honest fallback grid
  const totalDays = 26 * 7;
  const start = new Date(today);
  start.setUTCDate(start.getUTCDate() - (totalDays - 1) - today.getUTCDay());

  const weeks: ContributionDay[][] = [];
  let currentWeek: ContributionDay[] = [];
  let totalContributions = 0;

  for (let i = 0; i < totalDays + today.getUTCDay(); i++) {
    const cursor = new Date(start);
    cursor.setUTCDate(start.getUTCDate() + i);
    if (cursor > today) break;
    const key = cursor.toISOString().slice(0, 10);
    const count = countsByDate.get(key) ?? 0;
    totalContributions += count;

    currentWeek.push({
      date: key,
      count,
      weekday: cursor.getUTCDay(),
    });

    if (currentWeek.length === 7) {
      weeks.push(currentWeek);
      currentWeek = [];
    }
  }

  if (currentWeek.length > 0) {
    weeks.push(currentWeek);
  }

  return { totalContributions, weeks };
};

// Fetch real GitHub contribution calendar (GraphQL, or honest fallback to cached project commits)
router.get("/contributions", authMiddleware, async (req, res) => {
  try {
    const userId = (req as any).user?.userId;
    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "User authentication failed",
      });
    }

    const user = await User.findById(userId).select(
      "githubId githubUsername +githubAccessToken"
    );

    if (!user || !user.githubUsername || !user.githubAccessToken) {
      const cached = await buildWeeksFromCachedCommits(userId);
      return res.status(200).json({
        success: true,
        connected: false,
        source: "cached_commits",
        githubUsername: null,
        totalContributions: cached.totalContributions,
        weeks: cached.weeks,
      });
    }

    try {
      const accessToken = await getUserGithubAccessToken(userId);
      const calendar = await fetchUserContributions(
        accessToken,
        user.githubUsername
      );
      return res.status(200).json({
        success: true,
        connected: true,
        source: "github_graphql",
        githubUsername: user.githubUsername,
        totalContributions: calendar.totalContributions,
        weeks: calendar.weeks,
      });
    } catch (graphqlErr) {
      console.error("GitHub GraphQL contributions fallback:", graphqlErr);
      const cached = await buildWeeksFromCachedCommits(userId);
      return res.status(200).json({
        success: true,
        connected: true,
        source: "cached_commits",
        githubUsername: user.githubUsername,
        totalContributions: cached.totalContributions,
        weeks: cached.weeks,
      });
    }
  } catch (error) {
    console.error("GitHub contributions error:", error);
    return res.status(500).json({
      success: false,
      message: "Something went wrong while fetching contribution activity",
    });
  }
});

export default router;
