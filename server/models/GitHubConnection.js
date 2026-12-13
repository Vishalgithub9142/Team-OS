import mongoose from "mongoose";

const githubConnectionSchema = new mongoose.Schema(
  {
    workspaceId: { type: mongoose.Schema.Types.ObjectId, ref: "Workspace", required: true, index: true },
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true, unique: true },
    owner: { type: String, required: true, trim: true },
    repository: { type: String, required: true, trim: true },
    defaultBranch: { type: String, trim: true, default: "main" },
  },
  { timestamps: true }
);

export default mongoose.model("GitHubConnection", githubConnectionSchema);
