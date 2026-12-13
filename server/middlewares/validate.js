import mongoose from "mongoose";

export function validateObjectIdParams(...names) {
  return (req, res, next) => {
    for (const name of names) {
      const value = req.params[name];
      if (value !== undefined && !mongoose.isValidObjectId(value)) {
        return res.status(400).json({
          success: false,
          message: `Invalid ${name}.`,
        });
      }
    }

    next();
  };
}

export function validateObjectId(value) {
  return typeof value === "string" && mongoose.isValidObjectId(value);
}
