import express from "express";
import crypto from "node:crypto";
import mongoose from "mongoose";
import { z } from "zod";

import Invitation from "../models/Invitation.js";
import Workspace from "../models/Workspace.js";
import Membership from "../models/Membership.js";
import User from "../models/Users.js";

import { requireAuth } from "../middlewares/auth.js";
import { requireWorkspaceRole } from "../middlewares/WorkspaceAuth.js";
import { sendWorkspaceInvitation } from "../services/email.service.js";
import { env } from "../config/env.js";

const router = express.Router();

router.use(requireAuth);

const createInvitationSchema = z.object({
  email: z.string().trim().email().max(254),
  role: z.enum(["admin", "member"]).default("member"),
});

// CREATE INVITATION
router.post(
  "/:workspaceId/invitations",
  requireWorkspaceRole("owner", "admin"),
  async (req, res, next) => {
    try {
      const parsed = createInvitationSchema.safeParse(req.body);

      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          message: "Invalid invitation details.",
        });
      }

      const email = parsed.data.email.toLowerCase();
      const role = parsed.data.role;

      // Only owners can invite admins.
      if (role === "admin" && req.membership.role !== "owner") {
        return res.status(403).json({
          success: false,
          message: "Only workspace owners can invite admins.",
        });
      }

      const workspace = await Workspace.findById(req.params.workspaceId);

      if (!workspace) {
        return res.status(404).json({
          success: false,
          message: "Workspace not found.",
        });
      }

      const existingUser = await User.findOne({ email });

      if (existingUser) {
        const existingMembership = await Membership.findOne({
          workspaceId: workspace._id,
          userId: existingUser._id,
          status: "active",
        });

        if (existingMembership) {
          return res.status(409).json({
            success: false,
            message: "This user is already a workspace member.",
          });
        }
      }

      // Invalidate older pending invitations for this email.
      await Invitation.updateMany(
        {
          workspaceId: workspace._id,
          email,
          acceptedAt: null,
          revokedAt: null,
        },
        {
          $set: { revokedAt: new Date() },
        }
      );

      const rawToken = crypto.randomBytes(32).toString("hex");

      const tokenHash = crypto
        .createHash("sha256")
        .update(rawToken)
        .digest("hex");

      const expiresAt = new Date(Date.now() + 48 * 60 * 60 * 1000);

      await Invitation.create({
        workspaceId: workspace._id,
        email,
        role,
        invitedBy: req.user._id,
        tokenHash,
        expiresAt,
      });

      const invitationUrl = `${env.primaryClientOrigin}/accept-invitation?token=${rawToken}`;

      try {
        await sendWorkspaceInvitation({
          email,
          workspaceName: workspace.name,
          inviterName: req.user.name,
          invitationUrl,
        });
      } catch (emailError) {
        // Do not leave an unusable invitation pending.
        await Invitation.updateOne(
          { tokenHash, acceptedAt: null, revokedAt: null },
          { $set: { revokedAt: new Date() } }
        );

        throw emailError;
      }

      return res.status(201).json({
        success: true,
        message: "Invitation sent successfully.",
        ...(env.emailTestMode ? { testInvitationUrl: invitationUrl } : {}),
      });
    } catch (error) {
      next(error);
    }
  }
);

// ACCEPT INVITATION
router.post("/accept", async (req, res, next) => {
  try {
    const parsed = z.object({
      token: z.string().length(64),
    }).safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid invitation token.",
      });
    }

    const tokenHash = crypto
      .createHash("sha256")
      .update(parsed.data.token)
      .digest("hex");

    const email = req.user.email.toLowerCase();

    const invitation = await Invitation.findOne({
      tokenHash,
      email,
      acceptedAt: null,
      revokedAt: null,
      expiresAt: { $gt: new Date() },
    });

    if (!invitation) {
      return res.status(400).json({
        success: false,
        message: "Invitation is invalid, expired, or already used.",
      });
    }

    // Prevent duplicate memberships.
    const existingMembership = await Membership.findOne({
      workspaceId: invitation.workspaceId,
      userId: req.user._id,
    });

    if (existingMembership?.status === "active") {
      return res.status(409).json({
        success: false,
        message: "You are already a member of this workspace.",
      });
    }

    // Claim the invitation atomically.
    const claimedInvitation = await Invitation.findOneAndUpdate(
      {
        _id: invitation._id,
        acceptedAt: null,
        revokedAt: null,
        expiresAt: { $gt: new Date() },
      },
      {
        $set: { acceptedAt: new Date() },
      },
      { returnDocument: "after" }
    );

    if (!claimedInvitation) {
      return res.status(409).json({
        success: false,
        message: "This invitation has already been used.",
      });
    }

    try {
      if (existingMembership) {
        existingMembership.role = invitation.role;
        existingMembership.status = "active";
        await existingMembership.save();
      } else {
        await Membership.create({
          workspaceId: invitation.workspaceId,
          userId: req.user._id,
          role: invitation.role,
          status: "active",
        });
      }
    } catch (error) {
      // Restore invitation if membership creation or update fails.
      await Invitation.updateOne(
        { _id: invitation._id, acceptedAt: claimedInvitation.acceptedAt },
        { $set: { acceptedAt: null } }
      );

      if (error.code === 11000) {
        return res.status(409).json({
          success: false,
          message: "You are already a member of this workspace.",
        });
      }

      throw error;
    }

    return res.status(200).json({
      success: true,
      message: "You joined the workspace successfully.",
      workspaceId: invitation.workspaceId,
      role: invitation.role,
    });
  } catch (error) {
    next(error);
  }
});

export default router;