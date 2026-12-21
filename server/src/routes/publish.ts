import express from "express";
import mongoose from "mongoose";
import authMiddleware from "../middleware/authMiddleware.js";
import GeneratedContent from "../models/GeneratedContent.js";
import SocialAccount from "../models/SocialAccount.js";
import type { SocialPlatform } from "../models/User.js";
import {
  publishToLinkedIn,
  SocialPublishError,
} from "../services/linkedinServices.js";
import { publishToX } from "../services/xServices.js";
import { getAuthenticatedUserId } from "../utils/oauthHelpers.js";

const router = express.Router();

const isValidPlatformList = (val: unknown): val is SocialPlatform[] =>
  Array.isArray(val) &&
  val.length > 0 &&
  val.every((item) => item === "linkedin" || item === "x");

const extractErrorDetails = (
  err: unknown,
  fallbackMessage: string
): { message: string; reconnectRequired: boolean } => {
  if (err instanceof SocialPublishError) {
    return {
      message: err.message,
      reconnectRequired: err.reconnectRequired,
    };
  }
  if (err instanceof Error) {
    return {
      message: err.message,
      reconnectRequired: false,
    };
  }
  return {
    message: fallbackMessage,
    reconnectRequired: false,
  };
};

// GET /api/publish/accounts — Combined LinkedIn & X connection status
router.get("/accounts", authMiddleware, async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  if (!userId) {
    res.status(401).json({ success: false, message: "Please login first" });
    return;
  }

  const accounts = await SocialAccount.find({ userId });
  const linkedin = accounts.find((a) => a.platform === "linkedin");
  const x = accounts.find((a) => a.platform === "x");

  res.status(200).json({
    success: true,
    accounts: {
      linkedin: linkedin
        ? {
            connected: linkedin.connectionStatus === "connected",
            connectionStatus: linkedin.connectionStatus,
            displayName: linkedin.displayName,
            platformUserId: linkedin.platformUserId,
            tokenExpiresAt: linkedin.tokenExpiresAt,
          }
        : { connected: false, connectionStatus: "disconnected" },
      x: x
        ? {
            connected: x.connectionStatus === "connected",
            connectionStatus: x.connectionStatus,
            displayName: x.displayName,
            platformUsername: x.platformUsername,
            platformUserId: x.platformUserId,
            tokenExpiresAt: x.tokenExpiresAt,
          }
        : { connected: false, connectionStatus: "disconnected" },
    },
  });
});

// POST /api/publish/:contentId — Immediate manual publish
router.post("/:contentId", authMiddleware, async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  if (!userId) {
    res.status(401).json({ success: false, message: "Please login first" });
    return;
  }

  const contentId = String(req.params.contentId || "");
  if (!mongoose.Types.ObjectId.isValid(contentId)) {
    res.status(400).json({ success: false, message: "Invalid content ID" });
    return;
  }

  const content = await GeneratedContent.findOne({ _id: contentId, userId });
  if (!content) {
    res.status(404).json({ success: false, message: "Generated content not found" });
    return;
  }

  if (!content.approved) {
    res.status(400).json({
      success: false,
      message: "Content must be approved before publishing in manual mode.",
    });
    return;
  }

  const requestedPlatforms: SocialPlatform[] =
    req.body?.platforms !== undefined
      ? req.body.platforms
      : content.selectedPlatforms;

  if (!isValidPlatformList(requestedPlatforms)) {
    res.status(400).json({
      success: false,
      message: "Specify at least one valid platform: 'linkedin' or 'x'.",
    });
    return;
  }

  const uniquePlatforms = Array.from(new Set(requestedPlatforms));
  const results: Record<string, unknown> = {};
  let anySucceeded = false;

  for (const platform of uniquePlatforms) {
    const currentStatus = content.platformStatus[platform]?.status;

    if (currentStatus === "published") {
      results[platform] = {
        success: false,
        skipped: true,
        message: `Already published to ${platform}.`,
        platformPostId: content.platformStatus[platform].platformPostId,
      };
      continue;
    }

    if (currentStatus === "publishing") {
      results[platform] = {
        success: false,
        skipped: true,
        message: `Publishing to ${platform} is already in progress.`,
      };
      continue;
    }

    // Atomic lock before calling external API
    const locked = await GeneratedContent.findOneAndUpdate(
      {
        _id: contentId,
        userId,
        [`platformStatus.${platform}.status`]: {
          $nin: ["published", "publishing"],
        },
      },
      {
        $set: {
          [`platformStatus.${platform}.status`]: "publishing",
          [`platformStatus.${platform}.lastError`]: null,
        },
      },
      { new: true }
    );

    if (!locked) {
      results[platform] = {
        success: false,
        skipped: true,
        message: `Could not acquire publish lock for ${platform}.`,
      };
      continue;
    }

    try {
      const activeImage = content.customImage || content.projectCardImage || null;
      const published =
        platform === "linkedin"
          ? await publishToLinkedIn({
              userId,
              caption: content.linkedinCaption,
              hashtags: content.hashtags,
              imagePath: activeImage,
            })
          : await publishToX({
              userId,
              text: content.xPost,
            });

      await GeneratedContent.updateOne(
        { _id: contentId, userId },
        {
          $set: {
            [`platformStatus.${platform}.status`]: "published",
            [`platformStatus.${platform}.platformPostId`]: published.platformPostId,
            [`platformStatus.${platform}.publishedAt`]: new Date(),
            [`platformStatus.${platform}.lastError`]: null,
          },
        }
      );

      anySucceeded = true;
      results[platform] = {
        success: true,
        status: "published",
        platformPostId: published.platformPostId,
      };
    } catch (err: unknown) {
      const { message, reconnectRequired } = extractErrorDetails(
        err,
        `Failed to publish to ${platform}`
      );

      await GeneratedContent.updateOne(
        { _id: contentId, userId },
        {
          $set: {
            [`platformStatus.${platform}.status`]: "failed",
            [`platformStatus.${platform}.lastError`]: message,
          },
          $inc: {
            [`platformStatus.${platform}.retryCount`]: 1,
          },
        }
      );

      results[platform] = {
        success: false,
        status: "failed",
        message,
        reconnectRequired,
      };
    }
  }

  const updatedContent = await GeneratedContent.findById(contentId);

  res.status(anySucceeded ? 200 : 400).json({
    success: anySucceeded,
    message: anySucceeded
      ? "Publishing completed (check per-platform status)."
      : "Publishing failed or was skipped for requested platforms.",
    results,
    content: updatedContent,
  });
});

// POST /api/publish/:contentId/retry — Retry only failed platforms
router.post("/:contentId/retry", authMiddleware, async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  if (!userId) {
    res.status(401).json({ success: false, message: "Please login first" });
    return;
  }

  const contentId = String(req.params.contentId || "");
  if (!mongoose.Types.ObjectId.isValid(contentId)) {
    res.status(400).json({ success: false, message: "Invalid content ID" });
    return;
  }

  const content = await GeneratedContent.findOne({ _id: contentId, userId });
  if (!content) {
    res.status(404).json({ success: false, message: "Generated content not found" });
    return;
  }

  const candidates: SocialPlatform[] =
    req.body?.platforms !== undefined
      ? req.body.platforms
      : (["linkedin", "x"] as SocialPlatform[]);

  if (!isValidPlatformList(candidates)) {
    res.status(400).json({
      success: false,
      message: "Specify valid platform(s): 'linkedin' or 'x'.",
    });
    return;
  }

  const failedPlatforms = Array.from(new Set(candidates)).filter(
    (p) => content.platformStatus[p]?.status === "failed"
  );

  if (failedPlatforms.length === 0) {
    res.status(400).json({
      success: false,
      message: "No failed platforms available to retry.",
    });
    return;
  }

  const results: Record<string, unknown> = {};
  let anySucceeded = false;

  for (const platform of failedPlatforms) {
    const locked = await GeneratedContent.findOneAndUpdate(
      {
        _id: contentId,
        userId,
        [`platformStatus.${platform}.status`]: "failed",
      },
      {
        $set: {
          [`platformStatus.${platform}.status`]: "publishing",
          [`platformStatus.${platform}.lastError`]: null,
        },
      },
      { new: true }
    );

    if (!locked) continue;

    try {
      const activeImage = content.customImage || content.projectCardImage || null;
      const published =
        platform === "linkedin"
          ? await publishToLinkedIn({
              userId,
              caption: content.linkedinCaption,
              hashtags: content.hashtags,
              imagePath: activeImage,
            })
          : await publishToX({
              userId,
              text: content.xPost,
            });

      await GeneratedContent.updateOne(
        { _id: contentId, userId },
        {
          $set: {
            [`platformStatus.${platform}.status`]: "published",
            [`platformStatus.${platform}.platformPostId`]: published.platformPostId,
            [`platformStatus.${platform}.publishedAt`]: new Date(),
            [`platformStatus.${platform}.lastError`]: null,
          },
        }
      );

      anySucceeded = true;
      results[platform] = {
        success: true,
        status: "published",
        platformPostId: published.platformPostId,
      };
    } catch (err: unknown) {
      const { message, reconnectRequired } = extractErrorDetails(
        err,
        `Retry failed for ${platform}`
      );

      await GeneratedContent.updateOne(
        { _id: contentId, userId },
        {
          $set: {
            [`platformStatus.${platform}.status`]: "failed",
            [`platformStatus.${platform}.lastError`]: message,
          },
          $inc: {
            [`platformStatus.${platform}.retryCount`]: 1,
          },
        }
      );

      results[platform] = {
        success: false,
        status: "failed",
        message,
        reconnectRequired,
      };
    }
  }

  const updatedContent = await GeneratedContent.findById(contentId);

  res.status(anySucceeded ? 200 : 400).json({
    success: anySucceeded,
    message: anySucceeded
      ? "Retry completed."
      : "Retry failed for requested platform(s).",
    results,
    content: updatedContent,
  });
});

export default router;
