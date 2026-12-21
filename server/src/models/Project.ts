
import mongoose from "mongoose";

export interface IProjectLanguage {
  name: string;
  bytes: number;
  percentage: number;
}

export interface ICommitSummary {
  sha: string;
  message: string;
  authorName: string;
  date: Date;
  url: string;
}

interface IProject {
  userId: mongoose.Types.ObjectId;
  githubRepoId: number;
  name: string;
  fullName: string;
  description?: string;
  url: string;
  language?: string | null;
  isPrivate: boolean;
  stars: number;
  showOnProfile: boolean;
  languages: IProjectLanguage[];
  commitCount: number;
  recentCommits: ICommitSummary[];
  lastSyncedAt: Date | null;
}

const projectLanguageSchema = new mongoose.Schema<IProjectLanguage>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },
    bytes: {
      type: Number,
      required: true,
      min: 0,
    },
    percentage: {
      type: Number,
      required: true,
      min: 0,
      max: 100,
    },
  },
  { _id: false }
);

const commitSummarySchema = new mongoose.Schema<ICommitSummary>(
  {
    sha: {
      type: String,
      required: true,
    },
    message: {
      type: String,
      required: true,
    },
    authorName: {
      type: String,
      required: true,
    },
    date: {
      type: Date,
      required: true,
    },
    url: {
      type: String,
      required: true,
    },
  },
  { _id: false }
);

const projectSchema = new mongoose.Schema<IProject>(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    githubRepoId: {
      type: Number,
      required: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    fullName: {
      type: String,
      required: true,
    },
    description: {
      type: String,
      default: "",
    },
    url: {
      type: String,
      required: true,
    },
    language: {
      type: String,
      default: null,
    },
    isPrivate: {
      type: Boolean,
      default: false,
    },
    stars: {
      type: Number,
      default: 0,
    },
    showOnProfile: {
      type: Boolean,
      default: false,
    },
    languages: {
      type: [projectLanguageSchema],
      default: [],
    },
    commitCount: {
      type: Number,
      default: 0,
      min: 0,
    },
    recentCommits: {
      type: [commitSummarySchema],
      default: [],
    },
    lastSyncedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

projectSchema.index(
  { userId: 1, githubRepoId: 1 },
  { unique: true }
);

const Project = mongoose.model<IProject>("Project", projectSchema);

export default Project;
