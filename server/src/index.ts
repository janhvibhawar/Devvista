
import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import cookieParser from "cookie-parser";

import connectDB from "./config/database.js";
import authRoutes from "./routes/auth.js";
import githubRoutes from "./routes/github.js";
import projectRoutes from "./routes/projects.js";
import authMiddleware from "./middleware/authMiddleware.js";

dotenv.config();

const app = express();

// Middleware
app.use(cors());
app.use(express.json());
app.use(cookieParser(process.env.COOKIE_SECRET));

// Authentication routes
app.use("/api/auth", authRoutes);

// GitHub routes
app.use("/api/github", githubRoutes);

// Projects routes
app.use("/api/projects", projectRoutes);

// Health check
app.get("/api/health", (req, res) => {
  res.status(200).json({
    success: true,
    message: "DevVista server is running!",
  });
});

// Protected profile route
app.get("/api/auth/profile", authMiddleware, (req, res) => {
  res.status(200).json({
    success: true,
    message: "You have accessed a protected route!",
    user: (req as any).user,
  });
});

const PORT = process.env.PORT || 5000;

const startServer = async () => {
  await connectDB();

  app.listen(PORT, () => {
    console.log(`Server running on port ${PORT}`);
  });
};

startServer();
