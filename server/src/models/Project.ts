
import mongoose from "mongoose";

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
}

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
  },
  { timestamps: true }
);

projectSchema.index(
  { userId: 1, githubRepoId: 1 },
  { unique: true }
);

const Project = mongoose.model<IProject>("Project", projectSchema);

export default Project;
