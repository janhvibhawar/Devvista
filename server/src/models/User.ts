
import mongoose from "mongoose";

interface IUser {
  name: string;
  email: string;
  password: string;

  githubId?: number;
  githubUsername?: string;
  githubAccessToken?: string;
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
  },
  {
    timestamps: true,
  }
);

const User = mongoose.model<IUser>("User", userSchema);

export default User;
