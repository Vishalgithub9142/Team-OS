import mongoose from "mongoose";

const projectMemorySchema = new mongoose.Schema(
  {
    workspaceId: { type: mongoose.Schema.Types.ObjectId, ref: "Workspace", required: true, index: true },
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true, index: true },
    type: { type: String, enum: ["document", "decision", "chat", "retrospective", "code"], default: "document" },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    content: { type: String, required: true, maxlength: 10000 },
    embedding: { type: [Number], default: [] },
  },
  { timestamps: true }
);

projectMemorySchema.index({ workspaceId: 1, projectId: 1, createdAt: -1 });

export default mongoose.model("ProjectMemory", projectMemorySchema);
