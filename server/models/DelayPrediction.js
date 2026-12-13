import mongoose from "mongoose";

const delayPredictionSchema = new mongoose.Schema(
  {
    workspaceId: { type: mongoose.Schema.Types.ObjectId, ref: "Workspace", required: true, index: true },
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: "Project", required: true, index: true },
    riskScore: { type: Number, required: true, min: 0, max: 100 },
    completionRatio: { type: Number, required: true, min: 0, max: 1 },
    remainingHours: { type: Number, required: true, min: 0 },
    overdueTasks: { type: Number, required: true, min: 0 },
    velocityHoursPerDay: { type: Number, default: 0, min: 0 },
    predictedCompletionAt: { type: Date, default: null },
    predictedLate: { type: Boolean, default: null },
  },
  { timestamps: true }
);

delayPredictionSchema.index({ workspaceId: 1, projectId: 1, createdAt: -1 });

export default mongoose.model("DelayPrediction", delayPredictionSchema);
