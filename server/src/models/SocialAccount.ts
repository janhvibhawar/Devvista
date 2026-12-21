import mongoose from "mongoose";
import type { SocialPlatform } from "./User.js";

export type SocialConnectionStatus = "connected" | "expired" | "disconnected";

export interface ISocialAccount {
  userId: mongoose.Types.ObjectId;
  platform: SocialPlatform;
  platformUserId: string;
  platformUsername: string | null;
  displayName: string | null;
  accessToken: string;
  refreshToken: string | null;
  tokenExpiresAt: Date | null;
  scope: string | null;
  connectionStatus: SocialConnectionStatus;
}

const socialAccountSchema = new mongoose.Schema<ISocialAccount>(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    platform: {
      type: String,
      enum: ["linkedin", "x"],
      required: true,
    },
    platformUserId: {
      type: String,
      required: true,
      trim: true,
    },
    platformUsername: {
      type: String,
      default: null,
      trim: true,
    },
    displayName: {
      type: String,
      default: null,
      trim: true,
    },
    accessToken: {
      type: String,
      required: true,
      select: false,
    },
    refreshToken: {
      type: String,
      default: null,
      select: false,
    },
    tokenExpiresAt: {
      type: Date,
      default: null,
    },
    scope: {
      type: String,
      default: null,
    },
    connectionStatus: {
      type: String,
      enum: ["connected", "expired", "disconnected"],
      default: "connected",
    },
  },
  { timestamps: true }
);

socialAccountSchema.index({ userId: 1, platform: 1 }, { unique: true });

const SocialAccount = mongoose.model<ISocialAccount>(
  "SocialAccount",
  socialAccountSchema
);

export default SocialAccount;
