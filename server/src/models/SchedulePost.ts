import mongoose from "mongoose";
import type { SocialPlatform } from "./User.js";

export type ScheduledJobStatus =
  | "pending"
  | "processing"
  | "completed"
  | "partial_failed"
  | "failed"
  | "canceled";

export interface IScheduledPost {
  userId: mongoose.Types.ObjectId;
  contentId: mongoose.Types.ObjectId;
  platforms: SocialPlatform[];
  scheduledFor: Date;
  timezone: string;
  sourceMode: "manual" | "automatic";
  status: ScheduledJobStatus;
  attempts: number;
  lastError: string | null;
  processedAt: Date | null;
}

const scheduledPostSchema = new mongoose.Schema<IScheduledPost>(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    contentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "GeneratedContent",
      required: true,
    },
    platforms: {
      type: [String],
      enum: ["linkedin", "x"],
      required: true,
      validate: {
        validator: (arr: SocialPlatform[]) => Array.isArray(arr) && arr.length > 0,
        message: "At least one platform must be selected.",
      },
    },
    scheduledFor: {
      type: Date,
      required: true,
    },
    timezone: {
      type: String,
      default: "Asia/Kolkata",
      trim: true,
    },
    sourceMode: {
      type: String,
      enum: ["manual", "automatic"],
      default: "manual",
    },
    status: {
      type: String,
      enum: [
        "pending",
        "processing",
        "completed",
        "partial_failed",
        "failed",
        "canceled",
      ],
      default: "pending",
    },
    attempts: {
      type: Number,
      default: 0,
      min: 0,
    },
    lastError: {
      type: String,
      default: null,
    },
    processedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

scheduledPostSchema.index({ status: 1, scheduledFor: 1 });
scheduledPostSchema.index({ userId: 1, scheduledFor: 1 });

const ScheduledPost = mongoose.model<IScheduledPost>(
  "ScheduledPost",
  scheduledPostSchema
);

export default ScheduledPost;
