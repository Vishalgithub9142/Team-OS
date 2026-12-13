import User from "../models/Users.js";

export async function requireAuth(req, res, next) {
  try {
    const userId = req.session?.userId;

    if (!userId) {
      return res.status(401).json({
        success: false,
        message: "Please log in to continue.",
      });
    }

    const user = await User.findById(userId);

    if (!user) {
      req.session.destroy(() => {});

      return res.status(401).json({
        success: false,
        message: "Session is no longer valid.",
      });
    }

    req.user = user;
    next();
  } catch (error) {
    next(error);
  }
}