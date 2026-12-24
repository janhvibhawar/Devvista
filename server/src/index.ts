import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import cookieParser from "cookie-parser";

import connectDB from "./config/database.js";
import authRoutes from "./routes/auth.js";
import contentRoutes from "./routes/content.js";
import githubRoutes from "./routes/github.js";
import linkedinRoutes from "./routes/linkedin.js";
import projectRoutes from "./routes/projects.js";
import publicRoutes from "./routes/public.js";
import publishRoutes from "./routes/publish.js";
import scheduleRoutes from "./routes/schedule.js";
import xRoutes from "./routes/x.js";
import { UPLOADS_ROOT } from "./services/cardService.js";
import { startPublishScheduler } from "./services/schedulerService.js";

dotenv.config();

const app = express();

// Middleware
app.use(cors());
app.use(express.json());
app.use(cookieParser(process.env.COOKIE_SECRET));
app.use("/uploads", express.static(UPLOADS_ROOT));

// Authentication routes
app.use("/api/auth", authRoutes);

// GitHub routes
app.use("/api/github", githubRoutes);

// Projects routes
app.use("/api/projects", projectRoutes);

// Content generation and review routes
app.use("/api/content", contentRoutes);

// Social OAuth & publishing routes
app.use("/api/linkedin", linkedinRoutes);
app.use("/api/x", xRoutes);
app.use("/api/publish", publishRoutes);

// Scheduling & posting mode preferences routes
app.use("/api/schedule", scheduleRoutes);

// Public developer profile & visitor search routes
app.use("/api/public", publicRoutes);

// Health check
app.get("/api/health", (req, res) => {
  res.status(200).json({
    success: true,
    message: "DevVista server is running!",
  });
});

const PORT = process.env.PORT || 5000;

const startServer = async () => {
  await connectDB();

  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
    startPublishScheduler();
  });
};

startServer();
