import express from "express";
import mongoose from "mongoose";
import { z } from "zod";

import Project from "../models/Project.js";
import Task from "../models/Task.js";
import Activity from "../models/Activity.js";
import ChatMessage from "../models/ChatMessage.js";
import Notification from "../models/Notification.js";
import ProjectMemory from "../models/ProjectMemory.js";
import GitHubConnection from "../models/GitHubConnection.js";
import DelayPrediction from "../models/DelayPrediction.js";
import { requireAuth } from "../middlewares/auth.js";
import { requireWorkspaceRole } from "../middlewares/WorkspaceAuth.js";
import { validateObjectIdParams } from "../middlewares/validate.js";

const router = express.Router();
router.use(requireAuth);

const projectSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(1000).optional(),
  deadline: z.string().datetime({ offset: true }).nullable().optional(),
  priority: z.enum(["Low", "Medium", "High"]).optional(),
  status: z.enum(["Active", "Completed", "Archived"]).optional(),
});

router.post(
  "/:workspaceId/projects",
  requireWorkspaceRole("owner", "admin", "member"),
  async (req, res, next) => {
    try {
      const parsed = projectSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          message: "Invalid project details.",
        });
      }

      const project = await Project.create({
        workspaceId: req.params.workspaceId,
        name: parsed.data.name,
        description: parsed.data.description || "",
        deadline: parsed.data.deadline ? new Date(parsed.data.deadline) : null,
        priority: parsed.data.priority || "Medium",
        status: parsed.data.status || "Active",
        createdBy: req.user._id,
      });

      await Activity.create({
        workspaceId: req.params.workspaceId,
        projectId: project._id,
        actorId: req.user._id,
        type: "project_created",
        message: `Created project "${project.name}".`,
      });

      return res.status(201).json({ success: true, project });
    } catch (error) {
      if (error.code === 11000) {
        return res.status(409).json({
          success: false,
          message: "A project with this name already exists.",
        });
      }
      return next(error);
    }
  }
);

router.get(
  "/:workspaceId/projects",
  requireWorkspaceRole(),
  async (req, res, next) => {
    try {
      const workspaceId = new mongoose.Types.ObjectId(req.params.workspaceId);

      const [projects, stats] = await Promise.all([
        Project.find({ workspaceId: req.params.workspaceId })
          .sort({ createdAt: -1 })
          .lean(),
        Task.aggregate([
          { $match: { workspaceId } },
          {
            $group: {
              _id: "$projectId",
              taskCount: { $sum: 1 },
              completedCount: {
                $sum: { $cond: [{ $eq: ["$status", "Done"] }, 1, 0] },
              },
              pendingApproval: {
                $sum: { $cond: [{ $eq: ["$approvalStatus", "pending"] }, 1, 0] },
              },
            },
          },
        ]),
      ]);

      const statsByProject = new Map(
        stats.map((item) => [item._id.toString(), item])
      );

      return res.json({
        success: true,
        projects: projects.map((project) => {
          const item = statsByProject.get(project._id.toString());
          return {
            ...project,
            taskCount: item?.taskCount || 0,
            completedCount: item?.completedCount || 0,
            pendingApproval: item?.pendingApproval || 0,
          };
        }),
      });
    } catch (error) {
      return next(error);
    }
  }
);

router.get(
  "/:workspaceId/projects/:projectId",
  requireWorkspaceRole(),
  validateObjectIdParams("projectId"),
  async (req, res, next) => {
    try {
      const project = await Project.findOne({
        _id: req.params.projectId,
        workspaceId: req.params.workspaceId,
      });

      if (!project) {
        return res.status(404).json({
          success: false,
          message: "Project not found.",
        });
      }

      return res.json({ success: true, project });
    } catch (error) {
      return next(error);
    }
  }
);

router.patch(
  "/:workspaceId/projects/:projectId",
  requireWorkspaceRole("owner", "admin"),
  validateObjectIdParams("projectId"),
  async (req, res, next) => {
    try {
      const parsed = projectSchema
        .partial()
        .refine(
          (data) => Object.keys(data).length > 0,
          "At least one field is required."
        )
        .safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          message: "Invalid project update.",
        });
      }

      const update = { ...parsed.data };
      if (update.deadline !== undefined) {
        update.deadline = update.deadline ? new Date(update.deadline) : null;
      }

      const project = await Project.findOneAndUpdate(
        { _id: req.params.projectId, workspaceId: req.params.workspaceId },
        { $set: update },
        { returnDocument: "after", runValidators: true }
      );

      if (!project) {
        return res.status(404).json({
          success: false,
          message: "Project not found.",
        });
      }

      return res.json({ success: true, project });
    } catch (error) {
      if (error.code === 11000) {
        return res.status(409).json({
          success: false,
          message: "A project with this name already exists.",
        });
      }
      return next(error);
    }
  }
);

router.delete(
  "/:workspaceId/projects/:projectId",
  requireWorkspaceRole("owner", "admin"),
  validateObjectIdParams("projectId"),
  async (req, res, next) => {
    try {
      const project = await Project.findOneAndDelete({
        _id: req.params.projectId,
        workspaceId: req.params.workspaceId,
      });

      if (!project) {
        return res.status(404).json({
          success: false,
          message: "Project not found.",
        });
      }

      const tasks = await Task.find({
        projectId: project._id,
        workspaceId: req.params.workspaceId,
      }).select("_id");

      const taskIds = tasks.map((task) => task._id);

      await Promise.all([
        Task.deleteMany({
          projectId: project._id,
          workspaceId: req.params.workspaceId,
        }),
        ChatMessage.deleteMany({
          projectId: project._id,
          workspaceId: req.params.workspaceId,
        }),
        ProjectMemory.deleteMany({
          projectId: project._id,
          workspaceId: req.params.workspaceId,
        }),
        GitHubConnection.deleteMany({
          projectId: project._id,
          workspaceId: req.params.workspaceId,
        }),
        DelayPrediction.deleteMany({
          projectId: project._id,
          workspaceId: req.params.workspaceId,
        }),
        Notification.deleteMany({
          projectId: project._id,
          workspaceId: req.params.workspaceId,
        }),
        Activity.deleteMany({
          projectId: project._id,
          workspaceId: req.params.workspaceId,
        }),
      ]);

      if (taskIds.length > 0) {
        await Task.updateMany(
          {
            workspaceId: req.params.workspaceId,
            dependencies: { $in: taskIds },
          },
          { $pull: { dependencies: { $in: taskIds } } }
        );
      }

      return res.json({
        success: true,
        message: "Project deleted successfully.",
      });
    } catch (error) {
      return next(error);
    }
  }
);

export default router;
