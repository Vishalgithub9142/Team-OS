import mongoose from "mongoose";

const taskSchema = new mongoose.Schema(
  {
    workspaceId: { type: mongoose.Schema.Types.ObjectId, ref: "Workspace", required: true, index: true },
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true, index: true },
    title: { type: String, required: true, trim: true, minlength: 2, maxlength: 160 },
    description: { type: String, trim: true, maxlength: 2000, default: "" },
    status: { type: String, enum: ["Todo", "In Progress", "Done"], default: "Todo", index: true },
    approvalStatus: { type: String, enum: ["draft", "pending", "approved", "rejected"], default: "approved", index: true },
    priority: { type: String, enum: ["Low", "Medium", "High"], default: "Medium" },
    assigneeId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    dependencies: [{ type: mongoose.Schema.Types.ObjectId, ref: "Task" }],
    requiredSkills: [{ type: String, trim: true, lowercase: true }],
    dueDate: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    estimateHours: { type: Number, min: 0, max: 1000, default: null },
  },
  { timestamps: true }
);

taskSchema.index({ workspaceId: 1, projectId: 1, status: 1 });
taskSchema.index({ workspaceId: 1, projectId: 1, approvalStatus: 1 });
taskSchema.index({ workspaceId: 1, assigneeId: 1, status: 1 });
taskSchema.index({ workspaceId: 1, projectId: 1, title: 1 });

export default mongoose.model("Task", taskSchema);
