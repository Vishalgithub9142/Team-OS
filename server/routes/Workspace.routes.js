import express from "express";
import { z } from "zod";

import Workspace from "../models/Workspace.js";
import Membership from "../models/Membership.js";
import { requireAuth } from "../middlewares/auth.js";
import { requireWorkspaceRole } from "../middlewares/WorkspaceAuth.js";
import { validateObjectIdParams } from "../middlewares/validate.js";

const router = express.Router();

router.use(requireAuth);

const createWorkspaceSchema = z.object({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(500).optional(),
});

// CREATE WORKSPACE
router.post("/", async (req, res, next) => {
  let workspace;

  try {
    const parsed = createWorkspaceSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid workspace details.",
        errors: parsed.error.flatten().fieldErrors,
      });
    }

    workspace = await Workspace.create({
      name: parsed.data.name,
      description: parsed.data.description || "",
      createdBy: req.user._id,
    });

    try {
      await Membership.create({
        workspaceId: workspace._id,
        userId: req.user._id,
        role: "owner",
        status: "active",
      });
    } catch (error) {
      // Avoid leaving an orphan workspace if membership creation fails.
      await Workspace.deleteOne({ _id: workspace._id });
      throw error;
    }

    return res.status(201).json({
      success: true,
      message: "Workspace created successfully.",
      workspace,
    });
  } catch (error) {
    next(error);
  }
});

// GET ALL WORKSPACES OF LOGGED-IN USER
router.get("/", async (req, res, next) => {
  try {
    const memberships = await Membership.find({
      userId: req.user._id,
      status: "active",
    }).populate("workspaceId");

    const workspaces = memberships
      .filter((membership) => membership.workspaceId)
      .map((membership) => ({
        ...membership.workspaceId.toObject(),
        role: membership.role,
      }));

    return res.json({
      success: true,
      count: workspaces.length,
      workspaces,
    });
  } catch (error) {
    next(error);
  }
});

// GET ONE WORKSPACE
router.get(
  "/:workspaceId",
  requireWorkspaceRole(),
  validateObjectIdParams("workspaceId"),
  async (req, res, next) => {
    try {
      const workspace = await Workspace.findById(req.params.workspaceId);

      if (!workspace) {
        return res.status(404).json({
          success: false,
          message: "Workspace not found.",
        });
      }

      return res.json({
        success: true,
        workspace,
        membership: {
          role: req.membership.role,
        },
      });
    } catch (error) {
      next(error);
    }
  }
);

// UPDATE WORKSPACE
router.patch(
  "/:workspaceId",
  requireWorkspaceRole("owner", "admin"),
  validateObjectIdParams("workspaceId"),
  async (req, res, next) => {
    try {
      const parsed = z.object({
        name: z.string().trim().min(2).max(80).optional(),
        description: z.string().trim().max(500).optional(),
      }).strict().refine(
        (data) => Object.keys(data).length > 0,
        "At least one field is required."
      ).safeParse(req.body);

      if (!parsed.success) {
        return res.status(400).json({
          success: false,
          message: "Invalid workspace update.",
          errors: parsed.error.flatten().fieldErrors,
        });
      }

      const workspace = await Workspace.findByIdAndUpdate(
        req.params.workspaceId,
        { $set: parsed.data },
        { returnDocument: "after", runValidators: true }
      );

      if (!workspace) {
        return res.status(404).json({
          success: false,
          message: "Workspace not found.",
        });
      }

      return res.json({
        success: true,
        message: "Workspace updated successfully.",
        workspace,
      });
    } catch (error) {
      next(error);
    }
  }
);

export default router;