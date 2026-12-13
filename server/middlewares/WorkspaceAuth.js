import mongoose from "mongoose";
import Membership from "../models/Membership.js";

export function requireWorkspaceRole(...allowedRoles) {
  return async (req, res, next) => {
    try {
      const { workspaceId } = req.params;

      if (!mongoose.isValidObjectId(workspaceId)) {
        return res.status(400).json({
          success: false,
          message: "Invalid workspace ID.",
        });
      }

      const membership = await Membership.findOne({
        workspaceId,
        userId: req.user._id,
        status: "active",
      });

      if (!membership) {
        return res.status(403).json({
          success: false,
          message: "You are not a member of this workspace.",
        });
      }

      if (
        allowedRoles.length > 0 &&
        !allowedRoles.includes(membership.role)
      ) {
        return res.status(403).json({
          success: false,
          message: "You do not have permission for this action.",
        });
      }

      req.membership = membership;
      next();
    } catch (error) {
      next(error);
    }
  };
}