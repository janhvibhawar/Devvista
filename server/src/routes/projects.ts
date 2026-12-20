
import express from "express";
import Project from "../models/Project.js";
import authMiddleware from "../middleware/authMiddleware.js";

const router = express.Router();

// Save a GitHub repository as a DevVista project
router.post("/", authMiddleware, async (req, res) => {
  try {
    const userId = (req as any).user.userId;

    const {
      githubRepoId,
      name,
      fullName,
      description,
      url,
      language,
      isPrivate,
      stars,
    } = req.body;

    // Validate required project details
    if (
      !Number.isInteger(githubRepoId) ||
      githubRepoId <= 0 ||
      !name ||
      !fullName ||
      !url ||
      typeof isPrivate !== "boolean"
    ) {
      return res.status(400).json({
        success: false,
        message: "Please provide all required project details",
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
      name,
      fullName,
      description,
      url,
      language,
      isPrivate,
      stars,
    });

    return res.status(201).json({
      success: true,
      message: "Project saved successfully",
      project,
    });
  } catch (error) {
    console.error("Save project error:", error);

    return res.status(500).json({
      success: false,
      message: "Something went wrong while saving the project",
    });
  }
});

export default router;
