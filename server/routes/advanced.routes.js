import express from "express";
import mongoose from "mongoose";
import { z } from "zod";

import Activity from "../models/Activity.js";
import Notification from "../models/Notification.js";
import Task from "../models/Task.js";
import Project from "../models/Project.js";
import DelayPrediction from "../models/DelayPrediction.js";
import Membership from "../models/Membership.js";
import { requireAuth } from "../middlewares/auth.js";
import { requireWorkspaceRole } from "../middlewares/WorkspaceAuth.js";
import { validateObjectIdParams } from "../middlewares/validate.js";

const router = express.Router();
router.use(requireAuth);

router.get(
  "/:workspaceId/activity",
  requireWorkspaceRole(),
  async (req, res, next) => {
    try {
      const activity = await Activity.find({
        workspaceId: req.params.workspaceId,
      })
        .populate("actorId", "name email")
        .sort({ createdAt: -1 })
        .limit(100);

      return res.json({ success: true, activity });
    } catch (error) {
      return next(error);
    }
  }
);

router.get(
  "/:workspaceId/notifications",
  requireWorkspaceRole(),
  async (req, res, next) => {
    try {
      const notifications = await Notification.find({
        workspaceId: req.params.workspaceId,
        userId: req.user._id,
      })
        .sort({ createdAt: -1 })
        .limit(100);

      return res.json({ success: true, notifications });
    } catch (error) {
      return next(error);
    }
  }
);

router.post(
  "/:workspaceId/notifications/:notificationId/read",
  requireWorkspaceRole(),
  validateObjectIdParams("notificationId"),
  async (req, res, next) => {
    try {
      const result = await Notification.updateOne(
        {
          _id: req.params.notificationId,
          workspaceId: req.params.workspaceId,
          userId: req.user._id,
        },
        { $set: { readAt: new Date() } }
      );

      if (result.matchedCount === 0) {
        return res.status(404).json({
          success: false,
          message: "Notification not found.",
        });
      }

      return res.json({ success: true });
    } catch (error) {
      return next(error);
    }
  }
);

router.get(
  "/:workspaceId/projects/:projectId/dependencies",
  requireWorkspaceRole(),
  validateObjectIdParams("projectId"),
  async (req, res, next) => {
    try {
      const tasks = await Task.find({
        workspaceId: req.params.workspaceId,
        projectId: req.params.projectId,
        approvalStatus: "approved",
      })
        .populate("dependencies", "title status")
        .lean();

      const blocked = tasks
        .filter((task) =>
          (task.dependencies || []).some(
            (dependency) => dependency.status !== "Done"
          )
        )
        .map((task) => ({
          ...task,
          blockerIds: (task.dependencies || [])
            .filter((dependency) => dependency.status !== "Done")
            .map((dependency) => dependency._id),
        }));

      return res.json({ success: true, tasks, blocked });
    } catch (error) {
      return next(error);
    }
  }
);

router.patch(
  "/:workspaceId/projects/:projectId/tasks/:taskId/status",
  requireWorkspaceRole(),
  validateObjectIdParams("projectId", "taskId"),
  async (req, res, next) => {
    try {
      const parsed = z
        .object({
          status: z.enum(["Todo", "In Progress", "Done"]),
          force: z.boolean().optional(),
        })
        .safeParse(req.body);

      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          message: "Invalid task status.",
        });
      }

      const task = await Task.findOne({
        _id: req.params.taskId,
        workspaceId: req.params.workspaceId,
        projectId: req.params.projectId,
        approvalStatus: "approved",
      }).populate("dependencies", "title status");

      if (!task) {
        return res.status(404).json({
          success: false,
          message: "Approved task not found.",
        });
      }

      // Only leaders may override dependency enforcement.
      const canForce = ["owner", "admin"].includes(req.membership.role);
      const force = Boolean(parsed.data.force) && canForce;

      if (parsed.data.status === "Done" && !force) {
        const incomplete = (task.dependencies || []).filter(
          (dependency) => dependency.status !== "Done"
        );

        if (incomplete.length > 0) {
          if (task.assigneeId) {
            const existingNotification = await Notification.findOne({
              workspaceId: req.params.workspaceId,
              userId: task.assigneeId,
              taskId: task._id,
              title: "Task is blocked",
              readAt: null,
            });

            if (!existingNotification) {
              await Notification.create({
                workspaceId: req.params.workspaceId,
                userId: task.assigneeId,
                projectId: req.params.projectId,
                taskId: task._id,
                title: "Task is blocked",
                message: `"${task.title}" is waiting on ${incomplete
                  .map((dependency) => dependency.title)
                  .join(", ")}.`,
              });
            }
          }

          return res.status(409).json({
            success: false,
            message:
              "Complete task dependencies before marking this task Done.",
            dependencies: incomplete.map((dependency) => dependency.title),
          });
        }
      }

      const nextCompletedAt =
        parsed.data.status === "Done"
          ? task.status === "Done" && task.completedAt
            ? task.completedAt
            : new Date()
          : null;

      const updated = await Task.findOneAndUpdate(
        {
          _id: req.params.taskId,
          workspaceId: req.params.workspaceId,
          projectId: req.params.projectId,
          approvalStatus: "approved",
        },
        {
          $set: {
            status: parsed.data.status,
            completedAt: nextCompletedAt,
          },
        },
        { returnDocument: "after" }
      );

      if (!updated) {
        return res.status(404).json({
          success: false,
          message: "Approved task not found.",
        });
      }

      await Activity.create({
        workspaceId: req.params.workspaceId,
        projectId: req.params.projectId,
        taskId: updated._id,
        actorId: req.user._id,
        type: "status_changed",
        message: `Moved "${updated.title}" to ${updated.status}.`,
      });

      return res.json({ success: true, task: updated });
    } catch (error) {
      return next(error);
    }
  }
);

router.post(
  "/:workspaceId/projects/:projectId/tasks/:taskId/reallocation",
  requireWorkspaceRole("owner", "admin"),
  validateObjectIdParams("projectId", "taskId"),
  async (req, res, next) => {
    try {
      const task = await Task.findOne({
        _id: req.params.taskId,
        workspaceId: req.params.workspaceId,
        projectId: req.params.projectId,
      }).populate("assigneeId", "name email skills availability");

      if (!task) {
        return res.status(404).json({
          success: false,
          message: "Task not found.",
        });
      }

      const memberships = await Membership.find({
        workspaceId: req.params.workspaceId,
        status: "active",
      }).populate("userId", "name email skills availability");

      const activeTasks = await Task.find({
        workspaceId: req.params.workspaceId,
        projectId: req.params.projectId,
        status: { $ne: "Done" },
        assigneeId: { $ne: null },
      }).lean();

      const candidates = memberships
        .filter(
          (membership) =>
            membership.userId &&
            membership.userId._id.toString() !==
              task.assigneeId?._id?.toString()
        )
        .map((membership) => {
          const member = membership.userId;
          const skillSet = new Set(
            (member.skills || []).map((skill) => skill.toLowerCase())
          );
          const matches = (task.requiredSkills || []).filter((skill) =>
            skillSet.has(skill.toLowerCase())
          ).length;
          const activeHours = activeTasks
            .filter(
              (item) =>
                item.assigneeId?.toString() === member._id.toString()
            )
            .reduce((total, item) => total + (item.estimateHours || 0), 0);
          const score = Math.round(
            (task.requiredSkills?.length
              ? matches / task.requiredSkills.length
              : 1) *
              100 -
              activeHours +
              (member.availability ?? 100)
          );

          return {
            user: member,
            score,
            matches,
            activeHours,
            reason: `Matches ${matches} required skill(s) with ${activeHours} active hours.`,
          };
        })
        .sort((left, right) => right.score - left.score);

      return res.json({
        success: true,
        previousAssignee: task.assigneeId,
        candidates,
      });
    } catch (error) {
      return next(error);
    }
  }
);

router.patch(
  "/:workspaceId/projects/:projectId/tasks/:taskId/reallocation/approve",
  requireWorkspaceRole("owner", "admin"),
  validateObjectIdParams("projectId", "taskId"),
  async (req, res, next) => {
    try {
      const parsed = z
        .object({ assigneeId: z.string().min(1) })
        .safeParse(req.body);

      if (!parsed.success || !mongoose.isValidObjectId(parsed.data.assigneeId)) {
        return res.status(400).json({
          success: false,
          message: "Choose a valid member.",
        });
      }

      const previous = await Task.findOne({
        _id: req.params.taskId,
        workspaceId: req.params.workspaceId,
        projectId: req.params.projectId,
      });

      if (!previous) {
        return res.status(404).json({
          success: false,
          message: "Task not found.",
        });
      }

      const membership = await Membership.findOne({
        workspaceId: req.params.workspaceId,
        userId: parsed.data.assigneeId,
        status: "active",
      });

      if (!membership) {
        return res.status(400).json({
          success: false,
          message: "The selected assignee is not an active workspace member.",
        });
      }

      const updated = await Task.findOneAndUpdate(
        {
          _id: req.params.taskId,
          workspaceId: req.params.workspaceId,
          projectId: req.params.projectId,
        },
        { $set: { assigneeId: parsed.data.assigneeId } },
        { returnDocument: "after" }
      ).populate("assigneeId", "name email");

      if (!updated) {
        return res.status(404).json({
          success: false,
          message: "Task not found.",
        });
      }

      await Activity.create({
        workspaceId: req.params.workspaceId,
        projectId: req.params.projectId,
        taskId: updated._id,
        actorId: req.user._id,
        type: "task_reallocated",
        message: `Reallocated "${updated.title}" to ${
          updated.assigneeId?.name || "a member"
        }.`,
      });

      await Notification.create({
        workspaceId: req.params.workspaceId,
        userId: parsed.data.assigneeId,
        projectId: req.params.projectId,
        taskId: updated._id,
        title: "New task assignment",
        message: `You were assigned to "${updated.title}".`,
      });

      if (
        previous.assigneeId &&
        previous.assigneeId.toString() !== parsed.data.assigneeId
      ) {
        await Notification.create({
          workspaceId: req.params.workspaceId,
          userId: previous.assigneeId,
          projectId: req.params.projectId,
          taskId: updated._id,
          title: "Task reassigned",
          message: `"${updated.title}" was reassigned to ${
            updated.assigneeId?.name || "another member"
          }.`,
        });
      }

      return res.json({ success: true, task: updated });
    } catch (error) {
      return next(error);
    }
  }
);

router.get(
  "/:workspaceId/projects/:projectId/delay-history",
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

      const tasks = await Task.find({
        workspaceId: req.params.workspaceId,
        projectId: req.params.projectId,
        approvalStatus: "approved",
      }).lean();

      const completed = tasks.filter((task) => task.status === "Done");
      const unfinished = tasks.filter((task) => task.status !== "Done");
      const overdue = unfinished.filter(
        (task) => task.dueDate && new Date(task.dueDate).getTime() < Date.now()
      );
      const remainingHours = unfinished.reduce(
        (total, task) => total + (task.estimateHours || 0),
        0
      );
      const completionRatio = tasks.length
        ? completed.length / tasks.length
        : 0;
      const velocityWindowStart = Date.now() - 14 * 24 * 60 * 60 * 1000;

      const recentlyCompleted = completed.filter((task) => {
        const completedAt = task.completedAt || task.updatedAt;
        return new Date(completedAt).getTime() >= velocityWindowStart;
      });

      const recentCompletedHours = recentlyCompleted.reduce(
        (total, task) => total + (task.estimateHours || 1),
        0
      );
      const velocityHoursPerDay = recentCompletedHours / 14;

      const forecastDays =
        remainingHours === 0
          ? 0
          : velocityHoursPerDay > 0
            ? remainingHours / velocityHoursPerDay
            : null;

      const predictedCompletionAt =
        forecastDays === null
          ? null
          : new Date(Date.now() + forecastDays * 24 * 60 * 60 * 1000);

      const predictedLate =
        predictedCompletionAt && project.deadline
          ? predictedCompletionAt > new Date(project.deadline)
          : null;

      const riskScore = Math.min(
        100,
        Math.round(
          overdue.length * 20 +
            (1 - completionRatio) * 40 +
            (remainingHours > 40 ? 15 : 0) +
            (predictedLate ? 25 : 0) +
            (remainingHours > 0 && velocityHoursPerDay === 0 ? 15 : 0)
        )
      );

      // A GET must not grow history without bound. Persist at most one sample
      // every 15 minutes, or sooner when the risk score changes, and prune old
      // samples so the collection stays small.
      const latestPrediction = await DelayPrediction.findOne({
        workspaceId: req.params.workspaceId,
        projectId: req.params.projectId,
      }).sort({ createdAt: -1 });

      const sampleAgeMs = latestPrediction
        ? Date.now() - new Date(latestPrediction.createdAt).getTime()
        : Number.POSITIVE_INFINITY;

      const shouldRecord =
        !latestPrediction ||
        sampleAgeMs >= 15 * 60 * 1000 ||
        (latestPrediction.riskScore !== riskScore && sampleAgeMs >= 60 * 1000);

      if (shouldRecord) {
        await DelayPrediction.create({
          workspaceId: req.params.workspaceId,
          projectId: req.params.projectId,
          riskScore,
          completionRatio,
          remainingHours,
          overdueTasks: overdue.length,
          velocityHoursPerDay,
          predictedCompletionAt,
          predictedLate,
        });

        const stalePredictions = await DelayPrediction.find({
          workspaceId: req.params.workspaceId,
          projectId: req.params.projectId,
        })
          .sort({ createdAt: -1 })
          .skip(60)
          .select("_id")
          .lean();

        if (stalePredictions.length > 0) {
          await DelayPrediction.deleteMany({
            _id: { $in: stalePredictions.map((item) => item._id) },
          });
        }
      }

      const history = await DelayPrediction.find({
        workspaceId: req.params.workspaceId,
        projectId: req.params.projectId,
      })
        .sort({ createdAt: -1 })
        .limit(30);

      return res.json({
        success: true,
        history,
        latest: history[0] || null,
        projectDeadline: project.deadline,
        forecastWindowDays: 14,
      });
    } catch (error) {
      return next(error);
    }
  }
);

export default router;
