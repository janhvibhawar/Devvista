
import express from "express";
import mongoose from "mongoose";
import Project from "../models/Project.js";
import authMiddleware from "../middleware/authMiddleware.js";
import {
  GitHubApiError,
  fetchRepositoryActivity,
  getUserGithubAccessToken,
} from "../services/githubService.js";

const router = express.Router();

// Helper to check MongoDB duplicate key errors (code 11000)
const isDuplicateKeyError = (error: unknown): boolean => {
  return (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === 11000
  );
};

// Save a GitHub repository as a DevVista project
router.post("/", authMiddleware, async (req, res) => {
  try {
    const userId = (req as any).user?.userId;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "User authentication failed",
      });
    }

    const {
      githubRepoId,
      name,
      fullName,
      description,
      url,
      language,
      isPrivate,
      stars,
      showOnProfile,
    } = req.body ?? {};

    // Validate required project details
    if (
      !Number.isInteger(githubRepoId) ||
      githubRepoId <= 0 ||
      typeof name !== "string" ||
      !name.trim() ||
      typeof fullName !== "string" ||
      !fullName.trim() ||
      typeof url !== "string" ||
      !url.trim() ||
      typeof isPrivate !== "boolean"
    ) {
      return res.status(400).json({
        success: false,
        message: "Please provide all required project details",
      });
    }

    // Validate optional fields when provided
    if (description !== undefined && typeof description !== "string") {
      return res.status(400).json({
        success: false,
        message: "Description must be a string",
      });
    }

    if (
      language !== undefined &&
      language !== null &&
      typeof language !== "string"
    ) {
      return res.status(400).json({
        success: false,
        message: "Language must be a string or null",
      });
    }

    if (
      stars !== undefined &&
      (!Number.isInteger(stars) || stars < 0)
    ) {
      return res.status(400).json({
        success: false,
        message: "Stars must be a non-negative integer",
      });
    }

    if (
      showOnProfile !== undefined &&
      typeof showOnProfile !== "boolean"
    ) {
      return res.status(400).json({
        success: false,
        message: "showOnProfile must be a boolean",
      });
    }

    if (isPrivate && showOnProfile === true) {
      return res.status(400).json({
        success: false,
        message: "Private repositories cannot be shown on the public profile",
      });
    }

    // Check whether the project is already saved
    const existingProject = await Project.findOne({
      userId,
      githubRepoId,
    });

    if (existingProject) {
      return res.status(409).json({
        success: false,
        message: "This project is already saved",
      });
    }

    // Save the project in MongoDB
    const project = await Project.create({
      userId,
      githubRepoId,
      name: name.trim(),
      fullName: fullName.trim(),
      description: description ?? "",
      url: url.trim(),
      language: language ?? null,
      isPrivate,
      stars: stars ?? 0,
      showOnProfile: showOnProfile ?? false,
    });

    return res.status(201).json({
      success: true,
      message: "Project saved successfully",
      project,
    });
  } catch (error) {
    if (isDuplicateKeyError(error)) {
      return res.status(409).json({
        success: false,
        message: "This project is already saved",
      });
    }

    console.error("Save project error:", error);

    return res.status(500).json({
      success: false,
      message: "Something went wrong while saving the project",
    });
  }
});

// Get all saved projects for the authenticated developer
router.get("/", authMiddleware, async (req, res) => {
  try {
    const userId = (req as any).user?.userId;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "User authentication failed",
      });
    }

    const projects = await Project.find({ userId }).sort({
      updatedAt: -1,
    });

    return res.status(200).json({
      success: true,
      message:
        projects.length > 0
          ? "Projects retrieved successfully"
          : "No projects saved yet",
      count: projects.length,
      projects,
    });
  } catch (error) {
    console.error("Get projects error:", error);

    return res.status(500).json({
      success: false,
      message: "Something went wrong while fetching projects",
    });
  }
});

// Get a single saved project by ID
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
        message: "Invalid project ID",
      });
    }

    const project = await Project.findOne({ _id: id, userId });

    if (!project) {
      return res.status(404).json({
        success: false,
        message: "Project not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Project retrieved successfully",
      project,
    });
  } catch (error) {
    console.error("Get project by ID error:", error);

    return res.status(500).json({
      success: false,
      message: "Something went wrong while fetching the project",
    });
  }
});

// Update a saved project (including showcase/profile flag)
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
        message: "Invalid project ID",
      });
    }

    const { name, description, language, stars, showOnProfile } =
      req.body ?? {};

    const hasUpdatableField =
      name !== undefined ||
      description !== undefined ||
      language !== undefined ||
      stars !== undefined ||
      showOnProfile !== undefined;

    if (!hasUpdatableField) {
      return res.status(400).json({
        success: false,
        message: "Please provide at least one field to update",
      });
    }

    const project = await Project.findOne({ _id: id, userId });

    if (!project) {
      return res.status(404).json({
        success: false,
        message: "Project not found",
      });
    }

    if (name !== undefined) {
      if (typeof name !== "string" || !name.trim()) {
        return res.status(400).json({
          success: false,
          message: "Project name must be a non-empty string",
        });
      }
      project.name = name.trim();
    }

    if (description !== undefined) {
      if (typeof description !== "string") {
        return res.status(400).json({
          success: false,
          message: "Description must be a string",
        });
      }
      project.description = description;
    }

    if (language !== undefined) {
      if (language !== null && typeof language !== "string") {
        return res.status(400).json({
          success: false,
          message: "Language must be a string or null",
        });
      }
      project.language = language;
    }

    if (stars !== undefined) {
      if (!Number.isInteger(stars) || stars < 0) {
        return res.status(400).json({
          success: false,
          message: "Stars must be a non-negative integer",
        });
      }
      project.stars = stars;
    }

    if (showOnProfile !== undefined) {
      if (typeof showOnProfile !== "boolean") {
        return res.status(400).json({
          success: false,
          message: "showOnProfile must be a boolean",
        });
      }
      if (showOnProfile && project.isPrivate) {
        return res.status(400).json({
          success: false,
          message: "Private repositories cannot be shown on the public profile",
        });
      }
      project.showOnProfile = showOnProfile;
    }

    await project.save();

    return res.status(200).json({
      success: true,
      message: "Project updated successfully",
      project,
    });
  } catch (error) {
    console.error("Update project error:", error);

    return res.status(500).json({
      success: false,
      message: "Something went wrong while updating the project",
    });
  }
});

// Fetch and cache real GitHub activity for a saved project
router.get("/:id/activity", authMiddleware, async (req, res) => {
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
        message: "Invalid project ID",
      });
    }

    const project = await Project.findOne({ _id: id, userId });

    if (!project) {
      return res.status(404).json({
        success: false,
        message: "Project not found",
      });
    }

    const useCache = req.query.useCache === "true";

    if (useCache && project.lastSyncedAt) {
      return res.status(200).json({
        success: true,
        message: "Cached GitHub activity retrieved successfully",
        fromCache: true,
        activity: {
          repository: {
            id: project.githubRepoId,
            name: project.name,
            fullName: project.fullName,
            description: project.description ?? "",
            url: project.url,
            language: project.language ?? null,
            isPrivate: project.isPrivate,
            stars: project.stars,
          },
          languages: project.languages,
          commitCount: project.commitCount,
          recentCommits: project.recentCommits,
          syncedAt: project.lastSyncedAt,
        },
        project,
      });
    }

    const parts = project.fullName.split("/");
    const owner = parts[0];
    const repo = parts[1];

    if (parts.length !== 2 || !owner || !repo) {
      return res.status(400).json({
        success: false,
        message: "Project fullName must be in owner/repo format",
      });
    }

    const accessToken = await getUserGithubAccessToken(userId);
    const activity = await fetchRepositoryActivity(accessToken, owner, repo);

    // Cache fetched stats and keep core metadata fresh on the project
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

    return res.status(200).json({
      success: true,
      message: "GitHub activity fetched and cached successfully",
      fromCache: false,
      activity,
      project,
    });
  } catch (error) {
    if (error instanceof GitHubApiError) {
      return res.status(error.status).json({
        success: false,
        message: error.message,
        reconnectRequired: error.reconnectRequired,
      });
    }

    console.error("Project GitHub activity error:", error);

    return res.status(500).json({
      success: false,
      message: "Something went wrong while fetching GitHub activity",
    });
  }
});

// Delete a saved project by ID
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
        message: "Invalid project ID",
      });
    }

    const deletedProject = await Project.findOneAndDelete({
      _id: id,
      userId,
    });

    if (!deletedProject) {
      return res.status(404).json({
        success: false,
        message: "Project not found",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Project deleted successfully",
      project: deletedProject,
    });
  } catch (error) {
    console.error("Delete project error:", error);

    return res.status(500).json({
      success: false,
      message: "Something went wrong while deleting the project",
    });
  }
});

export default router;
