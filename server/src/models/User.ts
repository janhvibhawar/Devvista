import mongoose from "mongoose";

export type PostingMode = "manual" | "automatic";
export type SocialPlatform = "linkedin" | "x";

interface IUser {
  name: string;
  email: string;
  password: string;

  githubId?: number;
  githubUsername?: string;
  githubAccessToken?: string;

  isProfilePublic: boolean;
  profileSlug?: string | null;
  bio: string;

  postingMode: PostingMode;
  autoPostingPaused: boolean;
  autoPlatforms: SocialPlatform[];
  dailyGenerationCount: number;
  lastGenerationDate: string | null;
}

const userSchema = new mongoose.Schema<IUser>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },

    password: {
      type: String,
      required: true,
    },

    githubId: {
      type: Number,
      unique: true,
      sparse: true,
    },

    githubUsername: {
      type: String,
    },

    githubAccessToken: {
      type: String,
      select: false,
    },

    isProfilePublic: {
      type: Boolean,
      default: true,
    },

    profileSlug: {
      type: String,
      unique: true,
      sparse: true,
      lowercase: true,
      trim: true,
    },

    bio: {
      type: String,
      default: "",
      trim: true,
      maxlength: 300,
    },

    postingMode: {
      type: String,
      enum: ["manual", "automatic"],
      default: "manual",
    },

    autoPostingPaused: {
      type: Boolean,
      default: false,
    },

    autoPlatforms: {
      type: [String],
      enum: ["linkedin", "x"],
      default: [],
    },

    dailyGenerationCount: {
      type: Number,
      default: 0,
      min: 0,
    },

    lastGenerationDate: {
      type: String,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

const User = mongoose.model<IUser>("User", userSchema);

export default User;
