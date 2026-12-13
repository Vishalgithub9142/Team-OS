import express from "express";
import mongoose from "mongoose";
import { z } from "zod";

import Task from "../models/Task.js";
import Project from "../models/Project.js";
import Activity from "../models/Activity.js";
import Notification from "../models/Notification.js";
import Membership from "../models/Membership.js";
import { requireAuth } from "../middlewares/auth.js";
import { requireWorkspaceRole } from "../middlewares/WorkspaceAuth.js";
import { validateObjectIdParams } from "../middlewares/validate.js";

const router = express.Router();
router.use(requireAuth);

const skillSchema = z.array(z.string().trim().min(1).max(40)).max(30).optional();

const taskSchema = z.object({
  title: z.string().trim().min(2).max(160),
  description: z.string().trim().max(2000).optional(),
  status: z.enum(["Todo", "In Progress", "Done"]).optional(),
  approvalStatus: z
    .enum(["draft", "pending", "approved", "rejected"])
    .optional(),
  priority: z.enum(["Low", "Medium", "High"]).optional(),
  assigneeId: z.string().nullable().optional(),
  dependencies: z.array(z.string()).max(50).optional(),
  requiredSkills: skillSchema,
  dueDate: z.string().datetime({ offset: true }).nullable().optional(),
  estimateHours: z.number().min(0).max(1000).nullable().optional(),
});

async function findProject(workspaceId, projectId) {
  return Project.findOne({ _id: projectId, workspaceId }).select("_id name");
}

async function isActiveMember(workspaceId, userId) {
  return Membership.exists({
    workspaceId,
    userId,
    status: "active",
  });
}

async function validateAssignee(workspaceId, assigneeId) {
  if (assigneeId === null || assigneeId === undefined || assigneeId === "") {
    return { value: null };
  }

  if (!mongoose.isValidObjectId(assigneeId)) {
    return { error: "Invalid assignee." };
  }

  const member = await isActiveMember(workspaceId, assigneeId);
  if (!member) {
    return { error: "The assignee must be an active workspace member." };
  }

  return { value: assigneeId };
}

/**
 * Validates that every dependency belongs to the same project/workspace and
 * that adding them cannot create a cycle. All lookups are tenant-scoped.
 */
async function validateDependencies({
  workspaceId,
  projectId,
  dependencyIds,
  currentTaskId = null,
}) {
  const rawIds = (dependencyIds || []).map((id) => String(id));

  if (rawIds.some((id) => !mongoose.isValidObjectId(id))) {
    return { error: "Every dependency must be a valid task." };
  }

  const ids = [...new Set(rawIds)];

  if (currentTaskId && ids.includes(String(currentTaskId))) {
    return { error: "A task cannot depend on itself." };
  }

  if (ids.length === 0) return { value: [] };

  const found = await Task.find({
    _id: { $in: ids },
    workspaceId,
    projectId,
  }).select("_id");

  if (found.length !== ids.length) {
    return {
      error: "Dependencies must be tasks in the same project.",
    };
  }

  // Walk the dependency graph to detect a cycle that would point back at the
  // task being edited.
  if (currentTaskId) {
    const visited = new Set();
    const queue = [...ids];

    while (queue.length > 0) {
      const current = String(queue.shift());
      if (current === String(currentTaskId)) {
        return { error: "Circular task dependencies are not allowed." };
      }
      if (visited.has(current)) continue;
      visited.add(current);

      const task = await Task.findOne({
        _id: current,
        workspaceId,
        projectId,
      }).select("dependencies");

      for (const dependency of task?.dependencies || []) {
        queue.push(String(dependency));
      }
    }
  }

  return { value: ids };
}

router.get(
  "/:workspaceId/projects/:projectId/tasks",
  requireWorkspaceRole(),
  validateObjectIdParams("projectId"),
  async (req, res, next) => {
    try {
      const { includePending } = req.query;
      const canSeePending =
        includePending === "true" &&
        ["owner", "admin"].includes(req.membership.role);

      const filter = {
        workspaceId: req.params.workspaceId,
        projectId: req.params.projectId,
      };

      if (!canSeePending) {
        filter.approvalStatus = "approved";
      }

      const tasks = await Task.find(filter)
        .populate("assigneeId", "name email")
        .populate("createdBy", "name email")
        .populate("dependencies", "title status")
        .sort({ createdAt: -1 });

      return res.json({ success: true, tasks });
    } catch (error) {
      return next(error);
    }
  }
);

router.post(
  "/:workspaceId/projects/:projectId/tasks",
  requireWorkspaceRole(),
  validateObjectIdParams("projectId"),
  async (req, res, next) => {
    try {
      const parsed = taskSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          message: "Invalid task details.",
          errors: parsed.error.flatten().fieldErrors,
        });
      }

      const project = await findProject(
        req.params.workspaceId,
        req.params.projectId
      );
      if (!project) {
        return res.status(404).json({
          success: false,
          message: "Project not found.",
        });
      }

      const duplicate = await Task.findOne({
        workspaceId: req.params.workspaceId,
        projectId: req.params.projectId,
        title: parsed.data.title,
      }).collation({ locale: "en", strength: 2 });
      if (duplicate) {
        return res.status(409).json({
          success: false,
          message: "A task with this title already exists in this project.",
        });
      }

      const assignee = await validateAssignee(
        req.params.workspaceId,
        parsed.data.assigneeId
      );
      if (assignee.error) {
        return res.status(400).json({ success: false, message: assignee.error });
      }

      const leader = ["owner", "admin"].includes(req.membership.role);

      // Members may create work for themselves, but only leaders can assign
      // tasks to other people (skill-based allocation requires approval).
      if (
        !leader &&
        assignee.value &&
        String(assignee.value) !== String(req.user._id)
      ) {
        return res.status(403).json({
          success: false,
          message: "Only workspace leaders can assign tasks to other members.",
        });
      }

      const dependencies = await validateDependencies({
        workspaceId: req.params.workspaceId,
        projectId: req.params.projectId,
        dependencyIds: parsed.data.dependencies,
      });
      if (dependencies.error) {
        return res
          .status(400)
          .json({ success: false, message: dependencies.error });
      }

      const task = await Task.create({
        workspaceId: req.params.workspaceId,
        projectId: project._id,
        title: parsed.data.title,
        description: parsed.data.description || "",
        status: parsed.data.status || "Todo",
        approvalStatus: leader
          ? parsed.data.approvalStatus || "approved"
          : "approved",
        priority: parsed.data.priority || "Medium",
        assigneeId: assignee.value,
        dependencies: dependencies.value,
        requiredSkills: (parsed.data.requiredSkills || []).map((skill) =>
          skill.toLowerCase()
        ),
        dueDate: parsed.data.dueDate ? new Date(parsed.data.dueDate) : null,
        estimateHours: parsed.data.estimateHours ?? null,
        createdBy: req.user._id,
      });

      await Activity.create({
        workspaceId: req.params.workspaceId,
        projectId: req.params.projectId,
        taskId: task._id,
        actorId: req.user._id,
        type: "task_created",
        message: `Created task "${task.title}".`,
      });

      return res.status(201).json({ success: true, task });
    } catch (error) {
      return next(error);
    }
  }
);

router.patch(
  "/:workspaceId/projects/:projectId/tasks/:taskId",
  requireWorkspaceRole(),
  validateObjectIdParams("projectId", "taskId"),
  async (req, res, next) => {
    try {
      const parsed = taskSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          message: "Invalid task update.",
          errors: parsed.error.flatten().fieldErrors,
        });
      }

      const existing = await Task.findOne({
        _id: req.params.taskId,
        workspaceId: req.params.workspaceId,
        projectId: req.params.projectId,
      });

      if (!existing) {
        return res.status(404).json({
          success: false,
          message: "Task not found.",
        });
      }

      const leader = ["owner", "admin"].includes(req.membership.role);

      // Pending/rejected suggestions are leader-only until they are approved.
      if (!leader && existing.approvalStatus !== "approved") {
        return res.status(403).json({
          success: false,
          message: "This task is awaiting leader approval.",
        });
      }

      if (parsed.data.title) {
        const duplicate = await Task.findOne({
          workspaceId: req.params.workspaceId,
          projectId: req.params.projectId,
          title: parsed.data.title,
          _id: { $ne: req.params.taskId },
        }).collation({ locale: "en", strength: 2 });
        if (duplicate) {
          return res.status(409).json({
            success: false,
            message: "A task with this title already exists in this project.",
          });
        }
      }

      const update = { ...parsed.data };

      // Approval state changes must go through the dedicated approval endpoint
      // so duplicate-title checks, activity and notifications stay consistent.
      delete update.approvalStatus;

      if (update.assigneeId !== undefined) {
        const assignee = await validateAssignee(
          req.params.workspaceId,
          update.assigneeId
        );
        if (assignee.error) {
          return res
            .status(400)
            .json({ success: false, message: assignee.error });
        }

        if (
          !leader &&
          assignee.value &&
          String(assignee.value) !== String(req.user._id)
        ) {
          return res.status(403).json({
            success: false,
            message:
              "Only workspace leaders can assign tasks to other members.",
          });
        }

        update.assigneeId = assignee.value;
      }

      if (update.dependencies !== undefined) {
        const dependencies = await validateDependencies({
          workspaceId: req.params.workspaceId,
          projectId: req.params.projectId,
          dependencyIds: update.dependencies,
          currentTaskId: req.params.taskId,
        });
        if (dependencies.error) {
          return res
            .status(400)
            .json({ success: false, message: dependencies.error });
        }
        update.dependencies = dependencies.value;
      }

      if (update.requiredSkills !== undefined) {
        update.requiredSkills = update.requiredSkills.map((skill) =>
          skill.toLowerCase()
        );
      }

      if (update.dueDate !== undefined) {
        update.dueDate = update.dueDate ? new Date(update.dueDate) : null;
      }

      if (update.status === "Done") {
        const dependencyIds = (
          update.dependencies !== undefined
            ? update.dependencies
            : existing.dependencies || []
        ).map(String);

        if (dependencyIds.length > 0) {
          const incomplete = await Task.countDocuments({
            _id: { $in: dependencyIds },
            workspaceId: req.params.workspaceId,
            projectId: req.params.projectId,
            status: { $ne: "Done" },
          });

          if (incomplete > 0) {
            return res.status(409).json({
              success: false,
              message:
                "Complete task dependencies before marking this task Done.",
            });
          }
        }

        update.completedAt =
          existing.status === "Done" && existing.completedAt
            ? existing.completedAt
            : new Date();
      } else if (update.status) {
        update.completedAt = null;
      }

      const task = await Task.findOneAndUpdate(
        {
          _id: req.params.taskId,
          workspaceId: req.params.workspaceId,
          projectId: req.params.projectId,
        },
        { $set: update },
        { returnDocument: "after", runValidators: true }
      )
        .populate("assigneeId", "name email")
        .populate("dependencies", "title status");

      return res.json({ success: true, task });
    } catch (error) {
      return next(error);
    }
  }
);

router.patch(
  "/:workspaceId/projects/:projectId/tasks/:taskId/approval",
  requireWorkspaceRole("owner", "admin"),
  validateObjectIdParams("projectId", "taskId"),
  async (req, res, next) => {
    try {
      const parsed = z
        .object({
          approvalStatus: z.enum(["approved", "rejected"]),
          title: z.string().trim().min(2).max(160).optional(),
          priority: z.enum(["Low", "Medium", "High"]).optional(),
          estimateHours: z.number().min(0).max(1000).nullable().optional(),
          requiredSkills: skillSchema,
        })
        .safeParse(req.body);

      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          message: "Invalid approval update.",
        });
      }

      const existing = await Task.findOne({
        _id: req.params.taskId,
        workspaceId: req.params.workspaceId,
        projectId: req.params.projectId,
      });

      if (!existing) {
        return res.status(404).json({
          success: false,
          message: "Task not found.",
        });
      }

      const update = { approvalStatus: parsed.data.approvalStatus };
      if (parsed.data.title !== undefined) update.title = parsed.data.title;
      if (parsed.data.priority !== undefined) update.priority = parsed.data.priority;
      if (parsed.data.estimateHours !== undefined) {
        update.estimateHours = parsed.data.estimateHours;
      }
      if (parsed.data.requiredSkills !== undefined) {
        update.requiredSkills = parsed.data.requiredSkills.map((skill) =>
          skill.toLowerCase()
        );
      }

      // Approving a suggestion must not create a duplicate task title.
      if (parsed.data.approvalStatus === "approved") {
        const duplicate = await Task.findOne({
          workspaceId: req.params.workspaceId,
          projectId: req.params.projectId,
          title: update.title || existing.title,
          _id: { $ne: existing._id },
        }).collation({ locale: "en", strength: 2 });

        if (duplicate) {
          return res.status(409).json({
            success: false,
            message: "A task with this title already exists in this project.",
          });
        }
      }

      const task = await Task.findOneAndUpdate(
        {
          _id: req.params.taskId,
          workspaceId: req.params.workspaceId,
          projectId: req.params.projectId,
        },
        { $set: update },
        { returnDocument: "after", runValidators: true }
      );

      if (!task) {
        return res.status(404).json({
          success: false,
          message: "Task not found.",
        });
      }

      await Activity.create({
        workspaceId: req.params.workspaceId,
        projectId: req.params.projectId,
        taskId: task._id,
        actorId: req.user._id,
        type:
          parsed.data.approvalStatus === "approved"
            ? "task_approved"
            : "task_rejected",
        message: `${
          parsed.data.approvalStatus === "approved" ? "Approved" : "Rejected"
        } task "${task.title}".`,
      });

      return res.json({ success: true, task });
    } catch (error) {
      return next(error);
    }
  }
);

router.delete(
  "/:workspaceId/projects/:projectId/tasks/:taskId",
  requireWorkspaceRole(),
  validateObjectIdParams("projectId", "taskId"),
  async (req, res, next) => {
    try {
      const existing = await Task.findOne({
        _id: req.params.taskId,
        workspaceId: req.params.workspaceId,
        projectId: req.params.projectId,
      });

      if (!existing) {
        return res.status(404).json({
          success: false,
          message: "Task not found.",
        });
      }

      if (
        !["owner", "admin"].includes(req.membership.role) &&
        existing.approvalStatus !== "approved"
      ) {
        return res.status(403).json({
          success: false,
          message: "This task is awaiting leader approval.",
        });
      }

      const task = await Task.findOneAndDelete({
        _id: req.params.taskId,
        workspaceId: req.params.workspaceId,
        projectId: req.params.projectId,
      });

      if (!task) {
        return res.status(404).json({
          success: false,
          message: "Task not found.",
        });
      }

      await Task.updateMany(
        {
          workspaceId: req.params.workspaceId,
          projectId: req.params.projectId,
          dependencies: task._id,
        },
        { $pull: { dependencies: task._id } }
      );

      await Notification.deleteMany({
        workspaceId: req.params.workspaceId,
        taskId: task._id,
      });

      await Activity.create({
        workspaceId: req.params.workspaceId,
        projectId: req.params.projectId,
        taskId: task._id,
        actorId: req.user._id,
        type: "task_deleted",
        message: `Deleted task "${task.title}".`,
      });

      return res.json({
        success: true,
        message: "Task deleted successfully.",
      });
    } catch (error) {
      return next(error);
    }
  }
);

export default router;
