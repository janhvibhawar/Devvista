import mongoose from "mongoose";
import type { PostingMode, SocialPlatform } from "./User.js";

export type PlatformPublishState =
  | "draft"
  | "scheduled"
  | "publishing"
  | "published"
  | "failed";

export interface IPlatformStatusEntry {
  status: PlatformPublishState;
  platformPostId: string | null;
  publishedAt: Date | null;
  lastError: string | null;
  retryCount: number;
}

export interface IGeneratedContent {
  userId: mongoose.Types.ObjectId;
  projectId: mongoose.Types.ObjectId;
  projectSummary: string;
  linkedinCaption: string;
  xPost: string;
  hashtags: string[];
  projectCardImage: string;
  customImage: string | null;
  selectedPlatforms: SocialPlatform[];
  modeAtGeneration: PostingMode;
  approved: boolean;
  approvedAt: Date | null;
  platformStatus: {
    linkedin: IPlatformStatusEntry;
    x: IPlatformStatusEntry;
  };
}

const platformStatusEntrySchema =
  new mongoose.Schema<IPlatformStatusEntry>(
    {
      status: {
        type: String,
        enum: ["draft", "scheduled", "publishing", "published", "failed"],
        default: "draft",
      },
      platformPostId: {
        type: String,
        default: null,
      },
      publishedAt: {
        type: Date,
        default: null,
      },
      lastError: {
        type: String,
        default: null,
      },
      retryCount: {
        type: Number,
        default: 0,
        min: 0,
      },
    },
    { _id: false }
  );

const defaultPlatformStatus = (): IPlatformStatusEntry => ({
  status: "draft",
  platformPostId: null,
  publishedAt: null,
  lastError: null,
  retryCount: 0,
});

const generatedContentSchema = new mongoose.Schema<IGeneratedContent>(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    projectId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Project",
      required: true,
    },
    projectSummary: {
      type: String,
      required: true,
      trim: true,
    },
    linkedinCaption: {
      type: String,
      required: true,
      trim: true,
    },
    xPost: {
      type: String,
      required: true,
      trim: true,
      maxlength: 280,
    },
    hashtags: {
      type: [String],
      default: [],
    },
    projectCardImage: {
      type: String,
      required: true,
    },
    customImage: {
      type: String,
      default: null,
    },
    selectedPlatforms: {
      type: [String],
      enum: ["linkedin", "x"],
      default: ["linkedin", "x"],
    },
    modeAtGeneration: {
      type: String,
      enum: ["manual", "automatic"],
      default: "manual",
    },
    approved: {
      type: Boolean,
      default: false,
    },
    approvedAt: {
      type: Date,
      default: null,
    },
    platformStatus: {
      linkedin: {
        type: platformStatusEntrySchema,
        default: defaultPlatformStatus,
      },
      x: {
        type: platformStatusEntrySchema,
        default: defaultPlatformStatus,
      },
    },
  },
  { timestamps: true }
);

generatedContentSchema.index({ userId: 1, projectId: 1, createdAt: -1 });

const GeneratedContent = mongoose.model<IGeneratedContent>(
  "GeneratedContent",
  generatedContentSchema
);

export default GeneratedContent;
