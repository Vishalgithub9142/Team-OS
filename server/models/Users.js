import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      minlength: 2,
      maxlength: 60,
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
      maxlength: 254,
    },

    passwordHash: {
      type: String,
      required: true,
      select: false,
    },

    avatarUrl: {
      type: String,
      trim: true,
      maxlength: 500,
      default: "",
    },

    skillLevels: {
      type: [{ skill: String, level: { type: Number, min: 1, max: 5 } }],
      default: [],
      _id: false,
    },

    bio: {
      type: String,
      trim: true,
      maxlength: 500,
      default: "",
    },

    skills: {
      type: [{ type: String, trim: true, lowercase: true }],
      default: [],
    },

    availability: {
      type: Number,
      min: 0,
      max: 100,
      default: 100,
    },

    githubUsername: {
      type: String,
      trim: true,
      maxlength: 100,
      default: "",
    },
  },
  {
    timestamps: true,
  }
);

const User = mongoose.model("User", userSchema);

export default User;