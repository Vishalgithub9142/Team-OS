import express from "express";
import mongoose from "mongoose";
import { z } from "zod";

import Membership from "../models/Membership.js";
import Invitation from "../models/Invitation.js";
import Task from "../models/Task.js";
import Activity from "../models/Activity.js";
import { requireAuth } from "../middlewares/auth.js";
import { requireWorkspaceRole } from "../middlewares/WorkspaceAuth.js";
import { validateObjectIdParams } from "../middlewares/validate.js";

const router = express.Router();

router.use(requireAuth);

// GET WORKSPACE MEMBERS
router.get(
  "/:workspaceId/members",
  requireWorkspaceRole(),
  async (req, res, next) => {
    try {
      const members = await Membership.find({
        workspaceId: req.params.workspaceId,
        status: "active",
      })
        .populate("userId", "name email bio skills skillLevels availability avatarUrl githubUsername")
        .sort({ createdAt: 1 });

      return res.json({
        success: true,
        count: members.length,
        members: members.map((membership) => ({
          user: membership.userId,
          role: membership.role,
          joinedAt: membership.createdAt,
        })),
      });
    } catch (error) {
      next(error);
    }
  }
);

// CHANGE MEMBER ROLE — OWNER ONLY
router.patch(
  "/:workspaceId/members/:userId/role",
  requireWorkspaceRole("owner"),
  async (req, res, next) => {
    try {
      if (!mongoose.isValidObjectId(req.params.userId)) {
        return res.status(400).json({
          success: false,
          message: "Invalid user ID.",
        });
      }

      const parsed = z.object({
        role: z.enum(["admin", "member"]),
      }).safeParse(req.body);

      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          message: "Role must be admin or member.",
        });
      }

      const target = await Membership.findOne({
        workspaceId: req.params.workspaceId,
        userId: req.params.userId,
        status: "active",
      });

      if (!target) {
        return res.status(404).json({
          success: false,
          message: "Workspace member not found.",
        });
      }

      if (target.role === "owner") {
        return res.status(403).json({
          success: false,
          message: "Owner role cannot be changed here.",
        });
      }

      target.role = parsed.data.role;
      await target.save();

      return res.json({
        success: true,
        message: "Member role updated.",
        member: {
          userId: target.userId,
          role: target.role,
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

// REMOVE MEMBER
router.delete(
  "/:workspaceId/members/:userId",
  requireWorkspaceRole("owner", "admin"),
  async (req, res, next) => {
    try {
      if (!mongoose.isValidObjectId(req.params.userId)) {
        return res.status(400).json({
          success: false,
          message: "Invalid user ID.",
        });
      }

      const target = await Membership.findOne({
        workspaceId: req.params.workspaceId,
        userId: req.params.userId,
        status: "active",
      });

      if (!target) {
        return res.status(404).json({
          success: false,
          message: "Workspace member not found.",
        });
      }

      if (target.role === "owner") {
        return res.status(403).json({
          success: false,
          message: "The workspace owner cannot be removed.",
        });
      }

      // Admins can remove members, but not other admins.
      if (
        req.membership.role === "admin" &&
        target.role !== "member"
      ) {
        return res.status(403).json({
          success: false,
          message: "Admins can only remove members.",
        });
      }

      target.status = "inactive";
      await target.save();

      // Do not leave open work assigned to someone who no longer has access.
      await Task.updateMany(
        {
          workspaceId: req.params.workspaceId,
          assigneeId: target.userId,
          status: { $ne: "Done" },
        },
        { $set: { assigneeId: null } }
      );

      await Activity.create({
        workspaceId: req.params.workspaceId,
        actorId: req.user._id,
        type: "member_removed",
        message: "A member was removed from the workspace.",
      });

      return res.json({
        success: true,
        message: "Member removed successfully.",
      });
    } catch (error) {
      next(error);
    }
  }
);

// GET PENDING INVITATIONS
router.get(
  "/:workspaceId/invitations",
  requireWorkspaceRole("owner", "admin"),
  async (req, res, next) => {
    try {
      const invitations = await Invitation.find({
        workspaceId: req.params.workspaceId,
        acceptedAt: null,
        revokedAt: null,
        expiresAt: { $gt: new Date() },
      })
        .select("email role expiresAt createdAt invitedBy")
        .populate("invitedBy", "name email")
        .sort({ createdAt: -1 });

      return res.json({
        success: true,
        invitations,
      });
    } catch (error) {
      next(error);
    }
  }
);

// REVOKE INVITATION
router.delete(
  "/:workspaceId/invitations/:invitationId",
  requireWorkspaceRole("owner", "admin"),
  validateObjectIdParams("invitationId"),
  async (req, res, next) => {
    try {
      const invitation = await Invitation.findOne({
        _id: req.params.invitationId,
        workspaceId: req.params.workspaceId,
        acceptedAt: null,
        revokedAt: null,
        expiresAt: { $gt: new Date() },
      });

      if (!invitation) {
        return res.status(404).json({
          success: false,
          message: "Pending invitation not found.",
        });
      }

      if (
        req.membership.role === "admin" &&
        invitation.role !== "member"
      ) {
        return res.status(403).json({
          success: false,
          message: "Admins can only revoke member invitations.",
        });
      }

      invitation.revokedAt = new Date();
      await invitation.save();

      return res.json({
        success: true,
        message: "Invitation revoked successfully.",
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;