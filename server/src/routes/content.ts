import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import { unlink } from "node:fs/promises";
import path from "node:path";
import express from "express";
import type { Request, Response, NextFunction } from "express";
import mongoose from "mongoose";
import multer from "multer";

import authMiddleware from "../middleware/authMiddleware.js";
import GeneratedContent from "../models/GeneratedContent.js";
import Project from "../models/Project.js";
import ScheduledPost from "../models/SchedulePost.js";
import User from "../models/User.js";
import type { SocialPlatform } from "../models/User.js";
import {
  CUSTOM_IMAGES_DIR,
  deleteStoredUpload,
  generateProjectCard,
} from "../services/cardService.js";
import {
  GeminiApiError,
  generateProjectContent,
  normalizeHashtags,
} from "../services/geminiService.js";
import {
  GitHubApiError,
  fetchRepositoryActivity,
  getUserGithubAccessToken,
} from "../services/githubService.js";

const router = express.Router();

const VALID_PLATFORMS: SocialPlatform[] = ["linkedin", "x"];
const X_POST_MAX_LENGTH = 280;
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES: Record<string, string> = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/webp": ".webp",
};

const getDailyAiLimit = (): number => {
  const parsed = Number.parseInt(process.env.DAILY_AI_LIMIT ?? "", 10);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 10;
};

const getTodayUtcDate = (): string => new Date().toISOString().slice(0, 10);

const getDailyUsage = (
  user: { dailyGenerationCount: number; lastGenerationDate: string | null },
  todayUtc: string,
  limit: number
) => {
  const used =
    user.lastGenerationDate === todayUtc ? user.dailyGenerationCount : 0;
  return {
    used,
    limit,
    remaining: Math.max(0, limit - used),
  };
};

const parseSelectedPlatforms = (
  raw: unknown
): SocialPlatform[] | null => {
  if (!Array.isArray(raw) || raw.length === 0) {
    return null;
  }

  const unique = new Set<SocialPlatform>();
  for (const item of raw) {
    if (
      typeof item !== "string" ||
      !VALID_PLATFORMS.includes(item as SocialPlatform)
    ) {
      return null;
    }
    unique.add(item as SocialPlatform);
  }

  return Array.from(unique);
};

const getActiveImage = (content: {
  customImage: string | null;
  projectCardImage: string;
}): string => content.customImage ?? content.projectCardImage;

const removeTempFile = async (filePath: string | undefined): Promise<void> => {
  if (!filePath) {
    return;
  }
  try {
    await unlink(filePath);
  } catch {
    // Ignore cleanup errors for temporary files
  }
};

// Configure multer storage for custom project screenshots
const screenshotStorage = multer.diskStorage({
  destination: (_req, _file, callback) => {
    mkdirSync(CUSTOM_IMAGES_DIR, { recursive: true });
    callback(null, CUSTOM_IMAGES_DIR);
  },
  filename: (_req, file, callback) => {
    const ext = ALLOWED_IMAGE_TYPES[file.mimetype] ?? ".png";
    callback(null, `${randomUUID()}${ext}`);
  },
});

const uploadScreenshot = multer({
  storage: screenshotStorage,
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
  },
  fileFilter: (_req, file, callback) => {
    if (!ALLOWED_IMAGE_TYPES[file.mimetype]) {
      callback(
        new Error("Only PNG, JPEG, and WEBP image files are allowed")
      );
      return;
    }
    callback(null, true);
  },
});

const handleScreenshotUpload = (
  req: Request,
  res: Response,
  next: NextFunction
) => {
  uploadScreenshot.single("image")(req, res, (error: unknown) => {
    if (!error) {
      next();
      return;
    }

    if (error instanceof multer.MulterError) {
      if (error.code === "LIMIT_FILE_SIZE") {
        res.status(400).json({
          success: false,
          message: "Image size must be 5 MB or less",
        });
        return;
      }

      res.status(400).json({
        success: false,
        message: error.message,
      });
      return;
    }

    if (error instanceof Error) {
      res.status(400).json({
        success: false,
        message: error.message,
      });
      return;
    }

    res.status(400).json({
      success: false,
      message: "Invalid image upload",
    });
  });
};

// Sync project activity from GitHub if it has not been cached yet
const ensureProjectActivity = async (
  userId: string,
  project: InstanceType<typeof Project>
) => {
  if (project.lastSyncedAt) {
    return;
  }

  const parts = project.fullName.split("/");
  const owner = parts[0];
  const repo = parts[1];

  if (parts.length !== 2 || !owner || !repo) {
    throw new GitHubApiError(
      400,
      "Project fullName must be in owner/repo format",
      false
    );
  }

  const accessToken = await getUserGithubAccessToken(userId);
  const activity = await fetchRepositoryActivity(accessToken, owner, repo);

  project.name = activity.repository.name;
  project.fullName = activity.repository.fullName;
  project.description = activity.repository.description;
  project.url = activity.repository.url;
  project.language = activity.repository.language;
  project.isPrivate = activity.repository.isPrivate;
  project.stars = activity.repository.stars;
  if (project.isPrivate && project.showOnProfile) {
    project.showOnProfile = false;
  }
  project.languages = activity.languages;
  project.commitCount = activity.commitCount;
  project.recentCommits = activity.recentCommits;
  project.lastSyncedAt = activity.syncedAt;

  await project.save();
};

// Generate AI content and project card PNG for a saved project
router.post("/generate", authMiddleware, async (req, res) => {
  try {
    const userId = (req as any).user?.userId;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "User authentication failed",
      });
    }

    const { projectId, selectedPlatforms: rawPlatforms } = req.body ?? {};

    if (
      typeof projectId !== "string" ||
      !mongoose.isValidObjectId(projectId)
    ) {
      return res.status(400).json({
        success: false,
        message: "Please provide a valid projectId",
      });
    }

    let selectedPlatforms: SocialPlatform[] = ["linkedin", "x"];
    if (rawPlatforms !== undefined) {
      const parsedPlatforms = parseSelectedPlatforms(rawPlatforms);
      if (!parsedPlatforms) {
        return res.status(400).json({
          success: false,
          message:
            'selectedPlatforms must be a non-empty array containing "linkedin" and/or "x"',
        });
      }
      selectedPlatforms = parsedPlatforms;
    }

    const user = await User.findById(userId).select(
      "postingMode autoPostingPaused autoPlatforms dailyGenerationCount lastGenerationDate"
    );

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    const limit = getDailyAiLimit();
    const todayUtc = getTodayUtcDate();
    const usageBefore = getDailyUsage(user, todayUtc, limit);

    if (usageBefore.used >= limit) {
      return res.status(429).json({
        success: false,
        message: `Daily AI generation limit (${limit}) reached. Please try again tomorrow.`,
        dailyLimit: usageBefore,
      });
    }

    const project = await Project.findOne({ _id: projectId, userId });

    if (!project) {
      return res.status(404).json({
        success: false,
        message: "Project not found",
      });
    }

    // Use cached GitHub activity, or fetch live once if never synced
    await ensureProjectActivity(userId, project);

    const draft = await generateProjectContent({
      name: project.name,
      fullName: project.fullName,
      description: project.description ?? "",
      url: project.url,
      isPrivate: project.isPrivate,
      stars: project.stars,
      languages: project.languages,
      commitCount: project.commitCount,
      recentCommits: project.recentCommits,
    });

    const contentId = new mongoose.Types.ObjectId();

    const projectCardImage = await generateProjectCard({
      contentId: contentId.toString(),
      name: project.name,
      fullName: project.fullName,
      summary: draft.projectSummary,
      url: project.url,
      stars: project.stars,
      commitCount: project.commitCount,
      languages: project.languages,
    });

    let content;
    try {
      content = await GeneratedContent.create({
        _id: contentId,
        userId,
        projectId: project._id,
        projectSummary: draft.projectSummary,
        linkedinCaption: draft.linkedinCaption,
        xPost: draft.xPost,
        hashtags: draft.hashtags,
        projectCardImage,
        customImage: null,
        selectedPlatforms,
        modeAtGeneration: user.postingMode,
        approved: false,
        approvedAt: null,
      });
    } catch (saveError) {
      await deleteStoredUpload(projectCardImage);
      throw saveError;
    }

    // Increment daily AI generation usage only after generation & save succeed
    user.dailyGenerationCount = usageBefore.used + 1;
    user.lastGenerationDate = todayUtc;
    await user.save();

     // In Automatic Mode (when not paused), auto-approve and queue immediate publishing
 let autoScheduledPost = null;
 if (
   user.postingMode === "automatic" &&
   !user.autoPostingPaused &&
   user.autoPlatforms.length > 0
 ) {
   const autoTargets = Array.from(new Set(user.autoPlatforms));
   content.approved = true;
   content.approvedAt = new Date();
   content.selectedPlatforms = autoTargets;
   for (const platform of autoTargets) {
     content.platformStatus[platform].status = "scheduled";
   }
   await content.save();

   autoScheduledPost = await ScheduledPost.create({
     userId,
     contentId: content._id,
     platforms: autoTargets,
     scheduledFor: new Date(),
     timezone: "UTC",
     sourceMode: "automatic",
     status: "pending",
   });
 }


    const usageAfter = getDailyUsage(user, todayUtc, limit);

    return res.status(201).json({
      success: true,
      message: "Content and project card generated successfully",
      content,
      activeImage: getActiveImage(content),
      dailyLimit: usageAfter,
    });
  } catch (error) {
    if (error instanceof GitHubApiError) {
      return res.status(error.status).json({
        success: false,
        message: error.message,
        reconnectRequired: error.reconnectRequired,
      });
    }

    if (error instanceof GeminiApiError) {
      return res.status(error.status).json({
        success: false,
        message: error.message,
      });
    }

    console.error("Generate content error:", error);

    return res.status(500).json({
      success: false,
      message: "Something went wrong while generating content",
    });
  }
});

// List all generated content drafts for the authenticated developer
router.get("/", authMiddleware, async (req, res) => {
  try {
    const userId = (req as any).user?.userId;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "User authentication failed",
      });
    }

    const filter: {
      userId: string;
      projectId?: string;
    } = { userId };

    if (req.query.projectId !== undefined) {
      if (
        typeof req.query.projectId !== "string" ||
        !mongoose.isValidObjectId(req.query.projectId)
      ) {
        return res.status(400).json({
          success: false,
          message: "Invalid projectId query parameter",
        });
      }
      filter.projectId = req.query.projectId;
    }

    const contents = await GeneratedContent.find(filter)
      .sort({ createdAt: -1 })
      .populate("projectId", "name fullName url isPrivate stars language showOnProfile");

    return res.status(200).json({
      success: true,
      message:
        contents.length > 0
          ? "Generated content retrieved successfully"
          : "No generated content found yet",
      count: contents.length,
      contents,
    });
  } catch (error) {
    console.error("Get generated content error:", error);

    return res.status(500).json({
      success: false,
      message: "Something went wrong while fetching generated content",
    });
  }
});

// Get a single generated content item by ID
router.get("/:id", authMiddleware, async (req, res) => {
  try {
    const userId = (req as any).user?.userId;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "User authentication failed",
      });
    }

    const { id } = req.params;

    if (typeof id !== "string" || !mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid content ID",
      });
    }

    const content = await GeneratedContent.findOne({ _id: id, userId }).populate(
      "projectId",
      "name fullName url isPrivate stars language showOnProfile"
    );

    if (!content) {
      return res.status(404).json({
        success: false,
        message: "Generated content not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Generated content retrieved successfully",
      content,
      activeImage: getActiveImage(content),
    });
  } catch (error) {
    console.error("Get generated content by ID error:", error);

    return res.status(500).json({
      success: false,
      message: "Something went wrong while fetching generated content",
    });
  }
});

// Edit generated content (resets approval whenever text/hashtags change)
router.put("/:id", authMiddleware, async (req, res) => {
  try {
    const userId = (req as any).user?.userId;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "User authentication failed",
      });
    }

    const { id } = req.params;

    if (typeof id !== "string" || !mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid content ID",
      });
    }

    const {
      projectSummary,
      linkedinCaption,
      xPost,
      hashtags,
      selectedPlatforms,
    } = req.body ?? {};

    const hasUpdatableField =
      projectSummary !== undefined ||
      linkedinCaption !== undefined ||
      xPost !== undefined ||
      hashtags !== undefined ||
      selectedPlatforms !== undefined;

    if (!hasUpdatableField) {
      return res.status(400).json({
        success: false,
        message: "Please provide at least one field to update",
      });
    }

    const content = await GeneratedContent.findOne({ _id: id, userId });

    if (!content) {
      return res.status(404).json({
        success: false,
        message: "Generated content not found",
      });
    }

    if (projectSummary !== undefined) {
      if (typeof projectSummary !== "string" || !projectSummary.trim()) {
        return res.status(400).json({
          success: false,
          message: "projectSummary must be a non-empty string",
        });
      }
      content.projectSummary = projectSummary.trim();
    }

    if (linkedinCaption !== undefined) {
      if (
        content.platformStatus.linkedin.status === "published" ||
        content.platformStatus.linkedin.status === "publishing"
      ) {
        return res.status(409).json({
          success: false,
          message:
            "LinkedIn caption cannot be edited while publishing or after publication",
        });
      }

      if (typeof linkedinCaption !== "string" || !linkedinCaption.trim()) {
        return res.status(400).json({
          success: false,
          message: "linkedinCaption must be a non-empty string",
        });
      }
      content.linkedinCaption = linkedinCaption.trim();
    }

    if (xPost !== undefined) {
      if (
        content.platformStatus.x.status === "published" ||
        content.platformStatus.x.status === "publishing"
      ) {
        return res.status(409).json({
          success: false,
          message:
            "X post cannot be edited while publishing or after publication",
        });
      }

      if (typeof xPost !== "string" || !xPost.trim()) {
        return res.status(400).json({
          success: false,
          message: "xPost must be a non-empty string",
        });
      }

      const trimmedX = xPost.trim();
      if (trimmedX.length > X_POST_MAX_LENGTH) {
        return res.status(400).json({
          success: false,
          message: `xPost must be ${X_POST_MAX_LENGTH} characters or fewer (received ${trimmedX.length})`,
        });
      }

      content.xPost = trimmedX;
    }

    if (hashtags !== undefined) {
      if (!Array.isArray(hashtags)) {
        return res.status(400).json({
          success: false,
          message: "hashtags must be an array of strings",
        });
      }
      content.hashtags = normalizeHashtags(hashtags);
    }

    if (selectedPlatforms !== undefined) {
      const parsedPlatforms = parseSelectedPlatforms(selectedPlatforms);
      if (!parsedPlatforms) {
        return res.status(400).json({
          success: false,
          message:
            'selectedPlatforms must be a non-empty array containing "linkedin" and/or "x"',
        });
      }
      content.selectedPlatforms = parsedPlatforms;
    }

    // Any edit requires fresh explicit approval in manual mode
    content.approved = false;
    content.approvedAt = null;

    await content.save();

    return res.status(200).json({
      success: true,
      message: "Content updated successfully",
      content,
      activeImage: getActiveImage(content),
    });
  } catch (error) {
    console.error("Update generated content error:", error);

    return res.status(500).json({
      success: false,
      message: "Something went wrong while updating content",
    });
  }
});

// Regenerate AI content and project card PNG for an existing draft
router.post("/:id/regenerate", authMiddleware, async (req, res) => {
  try {
    const userId = (req as any).user?.userId;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "User authentication failed",
      });
    }

    const { id } = req.params;

    if (typeof id !== "string" || !mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid content ID",
      });
    }

    const content = await GeneratedContent.findOne({ _id: id, userId });

    if (!content) {
      return res.status(404).json({
        success: false,
        message: "Generated content not found",
      });
    }

    if (
      content.platformStatus.linkedin.status === "publishing" ||
      content.platformStatus.x.status === "publishing"
    ) {
      return res.status(409).json({
        success: false,
        message: "Cannot regenerate content while a post is publishing",
      });
    }

    const user = await User.findById(userId).select(
      "dailyGenerationCount lastGenerationDate"
    );

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    const limit = getDailyAiLimit();
    const todayUtc = getTodayUtcDate();
    const usageBefore = getDailyUsage(user, todayUtc, limit);

    if (usageBefore.used >= limit) {
      return res.status(429).json({
        success: false,
        message: `Daily AI generation limit (${limit}) reached. Please try again tomorrow.`,
        dailyLimit: usageBefore,
      });
    }

    const project = await Project.findOne({
      _id: content.projectId,
      userId,
    });

    if (!project) {
      return res.status(404).json({
        success: false,
        message: "Associated project not found",
      });
    }

    await ensureProjectActivity(userId, project);

    const draft = await generateProjectContent({
      name: project.name,
      fullName: project.fullName,
      description: project.description ?? "",
      url: project.url,
      isPrivate: project.isPrivate,
      stars: project.stars,
      languages: project.languages,
      commitCount: project.commitCount,
      recentCommits: project.recentCommits,
    });

    const newCardImage = await generateProjectCard({
      contentId: content._id.toString(),
      name: project.name,
      fullName: project.fullName,
      summary: draft.projectSummary,
      url: project.url,
      stars: project.stars,
      commitCount: project.commitCount,
      languages: project.languages,
    });

    const previousCardImage = content.projectCardImage;

    // Preserve already-published platform copy/status so history stays intact
    content.projectSummary = draft.projectSummary;
    if (content.platformStatus.linkedin.status !== "published") {
      content.linkedinCaption = draft.linkedinCaption;
    }
    if (content.platformStatus.x.status !== "published") {
      content.xPost = draft.xPost;
    }
    content.hashtags = draft.hashtags;
    content.projectCardImage = newCardImage;
    content.approved = false;
    content.approvedAt = null;

    await content.save();
    await deleteStoredUpload(previousCardImage);

    user.dailyGenerationCount = usageBefore.used + 1;
    user.lastGenerationDate = todayUtc;
    await user.save();

    const usageAfter = getDailyUsage(user, todayUtc, limit);

    return res.status(200).json({
      success: true,
      message: "Content and project card regenerated successfully",
      content,
      activeImage: getActiveImage(content),
      dailyLimit: usageAfter,
    });
  } catch (error) {
    if (error instanceof GitHubApiError) {
      return res.status(error.status).json({
        success: false,
        message: error.message,
        reconnectRequired: error.reconnectRequired,
      });
    }

    if (error instanceof GeminiApiError) {
      return res.status(error.status).json({
        success: false,
        message: error.message,
      });
    }

    console.error("Regenerate content error:", error);

    return res.status(500).json({
      success: false,
      message: "Something went wrong while regenerating content",
    });
  }
});

// Upload a custom screenshot to use instead of the generated project card
router.post(
  "/:id/upload-image",
  authMiddleware,
  handleScreenshotUpload,
  async (req, res) => {
    const uploadedFile = req.file;

    try {
      const userId = (req as any).user?.userId;

      if (!userId) {
        await removeTempFile(uploadedFile?.path);
        return res.status(401).json({
          success: false,
          message: "User authentication failed",
        });
      }

      const { id } = req.params;

      if (typeof id !== "string" || !mongoose.isValidObjectId(id)) {
        await removeTempFile(uploadedFile?.path);
        return res.status(400).json({
          success: false,
          message: "Invalid content ID",
        });
      }

      if (!uploadedFile) {
        return res.status(400).json({
          success: false,
          message: 'Please attach an image file in the "image" field',
        });
      }

      const content = await GeneratedContent.findOne({ _id: id, userId });

      if (!content) {
        await removeTempFile(uploadedFile.path);
        return res.status(404).json({
          success: false,
          message: "Generated content not found",
        });
      }

      const previousCustomImage = content.customImage;
      content.customImage = `/uploads/custom/${uploadedFile.filename}`;
      content.approved = false;
      content.approvedAt = null;

      await content.save();
      await deleteStoredUpload(previousCustomImage);

      return res.status(200).json({
        success: true,
        message: "Custom screenshot uploaded successfully",
        content,
        activeImage: getActiveImage(content),
      });
    } catch (error) {
      await removeTempFile(uploadedFile?.path);
      console.error("Upload custom image error:", error);

      return res.status(500).json({
        success: false,
        message: "Something went wrong while uploading the image",
      });
    }
  }
);

// Explicitly approve generated content for manual publishing or scheduling
router.post("/:id/approve", authMiddleware, async (req, res) => {
  try {
    const userId = (req as any).user?.userId;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "User authentication failed",
      });
    }

    const { id } = req.params;

    if (typeof id !== "string" || !mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid content ID",
      });
    }

    const content = await GeneratedContent.findOne({ _id: id, userId });

    if (!content) {
      return res.status(404).json({
        success: false,
        message: "Generated content not found",
      });
    }

    if (content.selectedPlatforms.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Select at least one platform before approving",
      });
    }

    if (
      content.selectedPlatforms.includes("x") &&
      content.xPost.length > X_POST_MAX_LENGTH
    ) {
      return res.status(400).json({
        success: false,
        message: `xPost must be ${X_POST_MAX_LENGTH} characters or fewer before approving`,
      });
    }

    const allSelectedPublished = content.selectedPlatforms.every(
      (platform) => content.platformStatus[platform].status === "published"
    );

    if (allSelectedPublished) {
      return res.status(409).json({
        success: false,
        message: "Selected platform(s) have already been published",
      });
    }

    content.approved = true;
    content.approvedAt = new Date();
    await content.save();

    return res.status(200).json({
      success: true,
      message: "Content approved successfully",
      content,
      activeImage: getActiveImage(content),
    });
  } catch (error) {
    console.error("Approve content error:", error);

    return res.status(500).json({
      success: false,
      message: "Something went wrong while approving content",
    });
  }
});

// Delete generated content and clean up its local image files
router.delete("/:id", authMiddleware, async (req, res) => {
  try {
    const userId = (req as any).user?.userId;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "User authentication failed",
      });
    }

    const { id } = req.params;

    if (typeof id !== "string" || !mongoose.isValidObjectId(id)) {
      return res.status(400).json({
        success: false,
        message: "Invalid content ID",
      });
    }

    const content = await GeneratedContent.findOne({ _id: id, userId });

    if (!content) {
      return res.status(404).json({
        success: false,
        message: "Generated content not found",
      });
    }

    if (
      content.platformStatus.linkedin.status === "publishing" ||
      content.platformStatus.x.status === "publishing"
    ) {
      return res.status(409).json({
        success: false,
        message: "Cannot delete content while a post is publishing",
      });
    }

    await content.deleteOne();
    await Promise.all([
      deleteStoredUpload(content.projectCardImage),
      deleteStoredUpload(content.customImage),
    ]);

    return res.status(200).json({
      success: true,
      message: "Generated content deleted successfully",
      content,
    });
  } catch (error) {
    console.error("Delete content error:", error);

    return res.status(500).json({
      success: false,
      message: "Something went wrong while deleting content",
    });
  }
});

export default router;
