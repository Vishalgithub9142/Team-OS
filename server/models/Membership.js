import mongoose from "mongoose";

const membershipSchema = new mongoose.Schema(
  {
    workspaceId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Workspace",
      required: true,
    },

    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    role: {
      type: String,
      enum: ["owner", "admin", "member"],
      default: "member",
      required: true,
    },

    status: {
      type: String,
      enum: ["active", "inactive"],
      default: "active",
    },
  },
  {
    timestamps: true,
  }
);

// A user can have only one membership per workspace.
membershipSchema.index(
  { workspaceId: 1, userId: 1 },
  { unique: true }
);
membershipSchema.index({ userId: 1, status: 1 });

const Membership = mongoose.model("Membership", membershipSchema);

export default Membership;