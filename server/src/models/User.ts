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
  githubPrivateReposApproved?: boolean;
  githubOAuthScope?: string | null;

  isProfilePublic: boolean;
  profileSlug?: string | null;
  bio: string;

  postingMode: PostingMode;
  autoPostingPaused: boolean;
  autoPlatforms: SocialPlatform[];
  dailyGenerationCount: number;
  lastGenerationDate: string | null;

  resetPasswordTokenHash?: string | null;
  resetPasswordExpiresAt?: Date | null;
}

const EMAIL_REGEX =
  /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)+$/;

const userSchema = new mongoose.Schema<IUser>(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 80,
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
      match: [EMAIL_REGEX, "Please provide a valid email address"],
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

    githubPrivateReposApproved: {
      type: Boolean,
      default: false,
    },

    githubOAuthScope: {
      type: String,
      default: null,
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

    resetPasswordTokenHash: {
      type: String,
      default: null,
      select: false,
    },

    resetPasswordExpiresAt: {
      type: Date,
      default: null,
      select: false,
    },
  },
  {
    timestamps: true,
  }
);

const User = mongoose.model<IUser>("User", userSchema);

export default User;
