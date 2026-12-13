import express from "express";
import mongoose from "mongoose";
import { z } from "zod";

import ChatMessage from "../models/ChatMessage.js";
import Project from "../models/Project.js";
import { requireAuth } from "../middlewares/auth.js";
import { requireWorkspaceRole } from "../middlewares/WorkspaceAuth.js";

const router = express.Router();
router.use(requireAuth);

router.get(
  "/:workspaceId/chat",
  requireWorkspaceRole(),
  async (req, res, next) => {
    try {
      const filter = { workspaceId: req.params.workspaceId };
      const projectId = req.query.projectId
        ? String(req.query.projectId)
        : null;

      if (projectId) {
        if (!mongoose.isValidObjectId(projectId)) {
          return res.status(400).json({
            success: false,
            message: "Invalid project.",
          });
        }

        const project = await Project.exists({
          _id: projectId,
          workspaceId: req.params.workspaceId,
        });

        if (!project) {
          return res.status(404).json({
            success: false,
            message: "Project not found.",
          });
        }

        filter.projectId = projectId;
      } else {
        filter.projectId = null;
      }

      const limit = Math.min(Math.max(Number(req.query.limit) || 200, 1), 200);

      const messages = await ChatMessage.find(filter)
        .populate("senderId", "name email avatarUrl")
        .sort({ createdAt: -1 })
        .limit(limit);

      return res.json({ success: true, messages: messages.reverse() });
    } catch (error) {
      return next(error);
    }
  }
);

router.post(
  "/:workspaceId/chat",
  requireWorkspaceRole(),
  async (req, res, next) => {
    try {
      const parsed = z
        .object({
          text: z.string().trim().min(1).max(2000),
          projectId: z.string().nullable().optional(),
        })
        .safeParse(req.body);

      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          message: "Message cannot be empty.",
        });
      }

      let projectId = parsed.data.projectId || null;

      if (projectId) {
        if (!mongoose.isValidObjectId(projectId)) {
          return res.status(400).json({
            success: false,
            message: "Invalid project.",
          });
        }

        const project = await Project.exists({
          _id: projectId,
          workspaceId: req.params.workspaceId,
        });

        if (!project) {
          return res.status(404).json({
            success: false,
            message: "Project not found.",
          });
        }
      } else {
        projectId = null;
      }

      const message = await ChatMessage.create({
        workspaceId: req.params.workspaceId,
        projectId,
        senderId: req.user._id,
        text: parsed.data.text,
      });

      await message.populate("senderId", "name email avatarUrl");

      const io = req.app.get("io");

      if (projectId) {
        io?.to(`project:${projectId}`).emit("chat-message", message);
      } else {
        io?.to(`workspace:${req.params.workspaceId}`).emit(
          "chat-message",
          message
        );
      }

      return res.status(201).json({ success: true, message });
    } catch (error) {
      return next(error);
    }
  }
);

export default router;
