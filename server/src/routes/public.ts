import express from "express";
import mongoose from "mongoose";
import authMiddleware from "../middleware/authMiddleware.js";
import GeneratedContent from "../models/GeneratedContent.js";
import Project from "../models/Project.js";
import User from "../models/User.js";
import { getAuthenticatedUserId } from "../utils/oauthHelpers.js";

const router = express.Router();

const escapeRegex = (str: string): string =>
  str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const buildShareHandle = (user: {
  _id: mongoose.Types.ObjectId;
  profileSlug?: string | null;
  githubUsername?: string;
}): string => user.profileSlug || user.githubUsername || user._id.toString();

// Helper: Fetch only eligible public projects that have at least one generated AI summary
const getEligibleShowcaseProjects = async (userId: mongoose.Types.ObjectId) => {
  const candidateProjects = await Project.find({
    userId,
    showOnProfile: true,
    isPrivate: false,
  }).sort({ updatedAt: -1 });

  if (candidateProjects.length === 0) return [];

  const projectIds = candidateProjects.map((p) => p._id);

  // Grab the newest generated summary per project
  const contents = await GeneratedContent.find({
    userId,
    projectId: { $in: projectIds },
  })
    .select("projectId projectSummary projectCardImage customImage createdAt")
    .sort({ createdAt: -1 });

  const latestSummaryByProject = new Map<
    string,
    { summary: string; cardImage: string }
  >();

  for (const item of contents) {
    const pid = item.projectId.toString();
    if (!latestSummaryByProject.has(pid) && item.projectSummary?.trim()) {
      latestSummaryByProject.set(pid, {
        summary: item.projectSummary.trim(),
        cardImage: item.customImage || item.projectCardImage,
      });
    }
  }

  return candidateProjects
    .filter((p) => latestSummaryByProject.has(p._id.toString()))
    .map((p) => {
      const showcase = latestSummaryByProject.get(p._id.toString())!;
      return {
        _id: p._id,
        name: p.name,
        fullName: p.fullName,
        description: p.description || "",
        summary: showcase.summary,
        cardImage: showcase.cardImage,
        url: p.url,
        language: p.language,
        languages: p.languages,
        stars: p.stars,
        commitCount: p.commitCount,
        lastSyncedAt: p.lastSyncedAt,
      };
    });
};

// GET /api/public/me/settings — Authenticated developer profile visibility settings
router.get("/me/settings", authMiddleware, async (req, res) => {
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
    profileSettings: {
      isProfilePublic: user.isProfilePublic,
      profileSlug: user.profileSlug || null,
      githubUsername: user.githubUsername || null,
      bio: user.bio || "",
      shareHandle: buildShareHandle(user),
    },
  });
});

// PUT /api/public/me/settings — Toggle public/private profile, slug, and bio
router.put("/me/settings", authMiddleware, async (req, res) => {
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

  const { isProfilePublic, profileSlug, bio } = req.body ?? {};

  if (isProfilePublic !== undefined) {
    if (typeof isProfilePublic !== "boolean") {
      res.status(400).json({
        success: false,
        message: "isProfilePublic must be a boolean.",
      });
      return;
    }
    user.isProfilePublic = isProfilePublic;
  }

  if (profileSlug !== undefined) {
    if (profileSlug === null || profileSlug === "") {
      user.profileSlug = null;
    } else if (typeof profileSlug === "string") {
      const cleaned = profileSlug.trim().toLowerCase();
      if (!/^[a-z0-9_-]{3,30}$/.test(cleaned)) {
        res.status(400).json({
          success: false,
          message:
            "profileSlug must be 3–30 characters using lowercase letters, numbers, hyphens, or underscores.",
        });
        return;
      }

      const conflict = await User.findOne({
        _id: { $ne: user._id },
        $or: [{ profileSlug: cleaned }, { githubUsername: cleaned }],
      });
      if (conflict) {
        res.status(409).json({
          success: false,
          message: "That profile handle is already taken.",
        });
        return;
      }
      user.profileSlug = cleaned;
    } else {
      res.status(400).json({
        success: false,
        message: "profileSlug must be a string or null.",
      });
      return;
    }
  }

  if (bio !== undefined) {
    if (typeof bio !== "string" || bio.trim().length > 300) {
      res.status(400).json({
        success: false,
        message: "bio must be a string up to 300 characters.",
      });
      return;
    }
    user.bio = bio.trim();
  }

  await user.save();

  res.status(200).json({
    success: true,
    message: "Public profile settings updated.",
    profileSettings: {
      isProfilePublic: user.isProfilePublic,
      profileSlug: user.profileSlug || null,
      githubUsername: user.githubUsername || null,
      bio: user.bio || "",
      shareHandle: buildShareHandle(user),
    },
  });
});

// GET /api/public/developers?q=... — Visitor search (NO LOGIN REQUIRED)
// Returns ONLY public profiles that have at least 1 eligible showcased project
router.get("/developers", async (req, res) => {
  const queryText =
    typeof req.query.q === "string" ? req.query.q.trim() : "";

  const userFilter: Record<string, unknown> = {
    isProfilePublic: true,
  };

  if (queryText) {
    const regex = new RegExp(escapeRegex(queryText), "i");
    userFilter.$or = [
      { name: regex },
      { githubUsername: regex },
      { profileSlug: regex },
    ];
  }

  const publicUsers = await User.find(userFilter)
    .select("name githubUsername profileSlug bio createdAt")
    .sort({ updatedAt: -1 })
    .limit(50);

  const developers = [];

  for (const dev of publicUsers) {
    const projects = await getEligibleShowcaseProjects(dev._id);
    if (projects.length === 0) continue;

    const topLanguages = Array.from(
      new Set(projects.map((p) => p.language).filter(Boolean))
    ).slice(0, 4);

    developers.push({
      _id: dev._id,
      name: dev.name,
      githubUsername: dev.githubUsername || null,
      profileSlug: dev.profileSlug || null,
      shareHandle: buildShareHandle(dev),
      bio: dev.bio || "",
      githubUrl: dev.githubUsername
        ? `https://github.com{dev.githubUsername}`
        : null,
      projectCount: projects.length,
      topLanguages,
      featuredProjects: projects.slice(0, 3),
    });
  }

  res.status(200).json({
    success: true,
    count: developers.length,
    developers,
  });
});

// GET /api/public/developers/:identifier — Single developer public profile (NO LOGIN REQUIRED)
router.get("/developers/:identifier", async (req, res) => {
  const rawIdentifier = String(req.params.identifier || "").trim();
  if (!rawIdentifier) {
    res.status(400).json({ success: false, message: "Developer identifier is required." });
    return;
  }

  const lookupConditions: Record<string, unknown>[] = [
    { profileSlug: rawIdentifier.toLowerCase() },
    { githubUsername: new RegExp(`^${escapeRegex(rawIdentifier)}$`, "i") },
  ];

  if (mongoose.Types.ObjectId.isValid(rawIdentifier)) {
    lookupConditions.push({ _id: rawIdentifier });
  }

  const dev = await User.findOne({ $or: lookupConditions }).select(
    "name githubUsername profileSlug bio isProfilePublic createdAt"
  );

  if (!dev || !dev.isProfilePublic) {
    res.status(404).json({
      success: false,
      message: "Public developer profile not found.",
    });
    return;
  }

  const projects = await getEligibleShowcaseProjects(dev._id);

  res.status(200).json({
    success: true,
    developer: {
      _id: dev._id,
      name: dev.name,
      githubUsername: dev.githubUsername || null,
      profileSlug: dev.profileSlug || null,
      shareHandle: buildShareHandle(dev),
      bio: dev.bio || "",
      githubUrl: dev.githubUsername
        ? `https://github.com{dev.githubUsername}`
        : null,
      projectCount: projects.length,
    },
    projects,
  });
});

export default router;
