import express from "express";
import mongoose from "mongoose";
import authMiddleware from "../middleware/authMiddleware.js";
import GeneratedContent from "../models/GeneratedContent.js";
import ScheduledPost from "../models/SchedulePost.js";
import User, { type PostingMode, type SocialPlatform } from "../models/User.js";
import { getAuthenticatedUserId } from "../utils/oauthHelpers.js";

const router = express.Router();

const isValidPlatformList = (val: unknown): val is SocialPlatform[] =>
  Array.isArray(val) &&
  val.length > 0 &&
  val.every((item) => item === "linkedin" || item === "x");

// GET /api/schedule/preferences — Read posting mode & auto-posting settings
router.get("/preferences", authMiddleware, async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  if (!userId) {
    res.status(401).json({ success: false, message: "Please login first" });
    return;
  }

  const user = await User.findById(userId);
  if (!user) {
    res.status(404).json({ success: false, message: "User not found" });
    return;
  }

  res.status(200).json({
    success: true,
    preferences: {
      postingMode: user.postingMode,
      autoPostingPaused: user.autoPostingPaused,
      autoPlatforms: user.autoPlatforms,
    },
  });
});

// PUT /api/schedule/preferences — Toggle manual/automatic mode, pause, or platforms
router.put("/preferences", authMiddleware, async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  if (!userId) {
    res.status(401).json({ success: false, message: "Please login first" });
    return;
  }

  const user = await User.findById(userId);
  if (!user) {
    res.status(404).json({ success: false, message: "User not found" });
    return;
  }

  const { postingMode, autoPostingPaused, autoPlatforms } = req.body ?? {};

  if (postingMode !== undefined) {
    if (postingMode !== "manual" && postingMode !== "automatic") {
      res.status(400).json({
        success: false,
        message: "postingMode must be 'manual' or 'automatic'.",
      });
      return;
    }
    user.postingMode = postingMode as PostingMode;
  }

  if (autoPostingPaused !== undefined) {
    if (typeof autoPostingPaused !== "boolean") {
      res.status(400).json({
        success: false,
        message: "autoPostingPaused must be a boolean.",
      });
      return;
    }
    user.autoPostingPaused = autoPostingPaused;
  }

  if (autoPlatforms !== undefined) {
    if (!Array.isArray(autoPlatforms) || !autoPlatforms.every((p) => p === "linkedin" || p === "x")) {
      res.status(400).json({
        success: false,
        message: "autoPlatforms must contain only 'linkedin' and/or 'x'.",
      });
      return;
    }
    user.autoPlatforms = Array.from(new Set(autoPlatforms)) as SocialPlatform[];
  }

  if (user.postingMode === "automatic" && user.autoPlatforms.length === 0) {
    res.status(400).json({
      success: false,
      message: "Select at least one platform in autoPlatforms when enabling automatic mode.",
    });
    return;
  }

  await user.save();

  res.status(200).json({
    success: true,
    message: "Posting preferences updated.",
    preferences: {
      postingMode: user.postingMode,
      autoPostingPaused: user.autoPostingPaused,
      autoPlatforms: user.autoPlatforms,
    },
  });
});

// POST /api/schedule — Schedule an approved content item for future publishing
router.post("/", authMiddleware, async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  if (!userId) {
    res.status(401).json({ success: false, message: "Please login first" });
    return;
  }

  const { contentId, scheduledFor, timezone, platforms } = req.body ?? {};

  if (!contentId || !mongoose.Types.ObjectId.isValid(String(contentId))) {
    res.status(400).json({ success: false, message: "Valid contentId is required." });
    return;
  }

  const parsedDate = new Date(String(scheduledFor || ""));
  if (!scheduledFor || Number.isNaN(parsedDate.getTime())) {
    res.status(400).json({
      success: false,
      message: "Valid ISO date/time is required in scheduledFor.",
    });
    return;
  }

  if (parsedDate.getTime() <= Date.now() - 30 * 1000) {
    res.status(400).json({
      success: false,
      message: "scheduledFor must be in the future.",
    });
    return;
  }

  const content = await GeneratedContent.findOne({ _id: contentId, userId });
  if (!content) {
    res.status(404).json({ success: false, message: "Generated content not found." });
    return;
  }

  if (!content.approved) {
    res.status(400).json({
      success: false,
      message: "Content must be approved before scheduling in manual mode.",
    });
    return;
  }

  const targetPlatforms: SocialPlatform[] =
    platforms !== undefined ? platforms : content.selectedPlatforms;

  if (!isValidPlatformList(targetPlatforms)) {
    res.status(400).json({
      success: false,
      message: "Select at least one valid platform: 'linkedin' or 'x'.",
    });
    return;
  }

  const uniquePlatforms = Array.from(new Set(targetPlatforms));

  for (const p of uniquePlatforms) {
    if (content.platformStatus[p]?.status === "published") {
      res.status(400).json({
        success: false,
        message: `Content is already published on ${p}.`,
      });
      return;
    }
  }

  const existingPending = await ScheduledPost.findOne({
    userId,
    contentId,
    status: { $in: ["pending", "processing"] },
  });

  if (existingPending) {
    res.status(400).json({
      success: false,
      message: "A scheduled post already exists for this content. Edit or cancel it instead.",
    });
    return;
  }

  const scheduledPost = await ScheduledPost.create({
    userId,
    contentId,
    platforms: uniquePlatforms,
    scheduledFor: parsedDate,
    timezone: typeof timezone === "string" && timezone.trim() ? timezone.trim() : "Asia/Kolkata",
    sourceMode: "manual",
    status: "pending",
  });

  const statusUpdates: Record<string, string> = {};
  for (const p of uniquePlatforms) {
    statusUpdates[`platformStatus.${p}.status`] = "scheduled";
  }

  await GeneratedContent.updateOne({ _id: contentId, userId }, { $set: statusUpdates });

  res.status(201).json({
    success: true,
    message: "Post scheduled successfully.",
    scheduledPost,
  });
});

// GET /api/schedule — List user's scheduled posts (optional ?status=pending)
router.get("/", authMiddleware, async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  if (!userId) {
    res.status(401).json({ success: false, message: "Please login first" });
    return;
  }

  const filter: Record<string, unknown> = { userId };
  if (typeof req.query.status === "string" && req.query.status.trim()) {
    filter.status = req.query.status.trim();
  }

  const scheduledPosts = await ScheduledPost.find(filter)
    .populate("contentId", "projectSummary linkedinCaption xPost hashtags projectCardImage customImage platformStatus approved")
    .sort({ scheduledFor: 1 });

  res.status(200).json({
    success: true,
    count: scheduledPosts.length,
    scheduledPosts,
  });
});

// PUT /api/schedule/:id — Edit scheduled time, platforms, or post copy before publication
router.put("/:id", authMiddleware, async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  if (!userId) {
    res.status(401).json({ success: false, message: "Please login first" });
    return;
  }

  const scheduleId = String(req.params.id || "");
  if (!mongoose.Types.ObjectId.isValid(scheduleId)) {
    res.status(400).json({ success: false, message: "Invalid scheduled post ID." });
    return;
  }

  const job = await ScheduledPost.findOne({ _id: scheduleId, userId });
  if (!job) {
    res.status(404).json({ success: false, message: "Scheduled post not found." });
    return;
  }

  if (job.status !== "pending") {
    res.status(400).json({
      success: false,
      message: `Cannot edit a scheduled post with status '${job.status}'.`,
    });
    return;
  }

  const { scheduledFor, timezone, platforms, linkedinCaption, xPost, hashtags } =
    req.body ?? {};

  if (scheduledFor !== undefined) {
    const parsedDate = new Date(String(scheduledFor));
    if (Number.isNaN(parsedDate.getTime()) || parsedDate.getTime() <= Date.now() - 30 * 1000) {
      res.status(400).json({
        success: false,
        message: "scheduledFor must be a valid future ISO date/time.",
      });
      return;
    }
    job.scheduledFor = parsedDate;
  }

  if (typeof timezone === "string" && timezone.trim()) {
    job.timezone = timezone.trim();
  }

  const oldPlatforms: SocialPlatform[] = [...(job.platforms as SocialPlatform[])];
  if (platforms !== undefined) {
    if (!isValidPlatformList(platforms)) {
      res.status(400).json({
        success: false,
        message: "Select at least one valid platform: 'linkedin' or 'x'.",
      });
      return;
    }
    job.platforms = Array.from(new Set(platforms));
  }

  const updatedPlatforms: SocialPlatform[] = [...(job.platforms as SocialPlatform[])];

  // Allow editing caption/xPost/hashtags before publication
  const content = await GeneratedContent.findOne({ _id: job.contentId, userId });
  if (content) {
    if (typeof linkedinCaption === "string" && linkedinCaption.trim()) {
      content.linkedinCaption = linkedinCaption.trim();
    }
    if (typeof xPost === "string" && xPost.trim()) {
      if (xPost.trim().length > 280) {
        res.status(400).json({
          success: false,
          message: "xPost cannot exceed 280 characters.",
        });
        return;
      }
      content.xPost = xPost.trim();
    }
    if (Array.isArray(hashtags)) {
      content.hashtags = hashtags
        .map((t) => String(t).trim())
        .filter(Boolean)
        .map((t) => (t.startsWith("#") ? t : `#${t}`));
    }

    for (const oldP of oldPlatforms) {
      if (!updatedPlatforms.includes(oldP) && content.platformStatus[oldP]?.status === "scheduled") {
        content.platformStatus[oldP].status = "draft";
      }
    }
    for (const newP of updatedPlatforms) {
      if (content.platformStatus[newP]?.status === "draft") {
        content.platformStatus[newP].status = "scheduled";
      }
    }
    await content.save();
  }

  await job.save();

  res.status(200).json({
    success: true,
    message: "Scheduled post updated.",
    scheduledPost: job,
  });
});

// DELETE /api/schedule/:id — Cancel a pending scheduled post before publication
router.delete("/:id", authMiddleware, async (req, res) => {
  const userId = getAuthenticatedUserId(req);
  if (!userId) {
    res.status(401).json({ success: false, message: "Please login first" });
    return;
  }

  const scheduleId = String(req.params.id || "");
  if (!mongoose.Types.ObjectId.isValid(scheduleId)) {
    res.status(400).json({ success: false, message: "Invalid scheduled post ID." });
    return;
  }

  const job = await ScheduledPost.findOne({ _id: scheduleId, userId });
  if (!job) {
    res.status(404).json({ success: false, message: "Scheduled post not found." });
    return;
  }

  if (job.status !== "pending") {
    res.status(400).json({
      success: false,
      message: `Only pending scheduled posts can be canceled (current status: '${job.status}').`,
    });
    return;
  }

  job.status = "canceled";
  await job.save();

  const content = await GeneratedContent.findOne({ _id: job.contentId, userId });
  if (content) {
    const jobPlatforms: SocialPlatform[] = [...(job.platforms as SocialPlatform[])];
    for (const p of jobPlatforms) {
      if (content.platformStatus[p]?.status === "scheduled") {
        content.platformStatus[p].status = "draft";
      }
    }
    await content.save();
  }

  res.status(200).json({
    success: true,
    message: "Scheduled post canceled.",
    scheduledPost: job,
  });
});

export default router;
