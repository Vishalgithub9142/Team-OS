import express from "express";
import argon2 from "argon2";
import { z } from "zod";
import { rateLimit } from "express-rate-limit";

import User from "../models/Users.js";
import { requireAuth } from "../middlewares/auth.js";
import { clientKeyGenerator } from "../middlewares/rateLimit.js";
import { env } from "../config/env.js";
import { sessionCookieSameSite } from "../config/session.js";

const router = express.Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: env.authRateLimitMax,
  standardHeaders: "draft-8",
  legacyHeaders: false,
  keyGenerator: clientKeyGenerator,
  message: {
    success: false,
    message: "Too many attempts. Please try again later.",
  },
});

const ARGON2_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
};

// Verify unknown accounts against a real hash so response timing cannot be
// used to enumerate which emails have an account.
const DUMMY_PASSWORD_HASH = await argon2.hash(
  "teamos-timing-equalizer",
  ARGON2_OPTIONS
);

const passwordSchema = z
  .string()
  .min(8)
  .max(128)
  .refine(
    (value) => /[A-Za-z]/.test(value) && /\d/.test(value),
    "Password must contain at least one letter and one number."
  );

const registerSchema = z.object({
  name: z.string().trim().min(2).max(60),
  email: z.string().trim().email().max(254),
  password: passwordSchema,
});

const loginSchema = z.object({
  email: z.string().trim().email().max(254),
  password: z.string().min(1).max(128),
});

const profileSchema = z.object({
  name: z.string().trim().min(2).max(60).optional(),
  bio: z.string().trim().max(500).optional(),
  skills: z.array(z.string().trim().min(1).max(40)).max(30).optional(),
  skillLevels: z
    .array(
      z.object({
        skill: z.string().trim().min(1).max(40),
        level: z.number().int().min(1).max(5),
      })
    )
    .max(30)
    .optional(),
  avatarUrl: z
    .string()
    .trim()
    .max(500)
    .refine(
      (value) =>
        value === "" ||
        (() => {
          try {
            const url = new URL(value);
            return url.protocol === "https:" || url.protocol === "http:";
          } catch {
            return false;
          }
        })(),
      "Avatar URL must be an http(s) URL."
    )
    .optional(),
  availability: z.number().min(0).max(100).optional(),
  githubUsername: z
    .string()
    .trim()
    .max(100)
    .regex(/^[A-Za-z0-9-]*$/, "Invalid GitHub username.")
    .optional(),
});

function serializeUser(user) {
  return {
    id: user._id,
    name: user.name,
    email: user.email,
    bio: user.bio,
    skills: user.skills,
    skillLevels: user.skillLevels,
    avatarUrl: user.avatarUrl,
    availability: user.availability,
    githubUsername: user.githubUsername,
  };
}

function establishSession(req, next, user, onSaved) {
  // Regenerate the session to prevent session fixation.
  req.session.regenerate((error) => {
    if (error) return next(error);

    req.session.userId = user._id.toString();

    req.session.save((saveError) => {
      if (saveError) return next(saveError);
      return onSaved();
    });
  });
}

// REGISTER
router.post("/register", authLimiter, async (req, res, next) => {
  try {
    const parsed = registerSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Please check your registration details.",
        errors: parsed.error.flatten().fieldErrors,
      });
    }

    const name = parsed.data.name;
    const email = parsed.data.email.toLowerCase();
    const password = parsed.data.password;

    const existingUser = await User.findOne({ email });

    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: "An account with this email already exists.",
      });
    }

    const passwordHash = await argon2.hash(password, ARGON2_OPTIONS);

    const user = await User.create({
      name,
      email,
      passwordHash,
    });

    establishSession(req, next, user, () =>
      res.status(201).json({
        success: true,
        message: "Account created successfully.",
        user: serializeUser(user),
      })
    );
  } catch (error) {
    // Handle a duplicate email race condition.
    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "An account with this email already exists.",
      });
    }

    next(error);
  }
});

// LOGIN
router.post("/login", authLimiter, async (req, res, next) => {
  try {
    const parsed = loginSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Please enter a valid email and password.",
      });
    }

    const email = parsed.data.email.toLowerCase();
    const password = parsed.data.password;

    const user = await User.findOne({ email }).select("+passwordHash");

    const passwordMatches = await argon2.verify(
      user?.passwordHash || DUMMY_PASSWORD_HASH,
      password
    );

    if (!user || !passwordMatches) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password.",
      });
    }

    establishSession(req, next, user, () =>
      res.status(200).json({
        success: true,
        message: "Login successful.",
        user: serializeUser(user),
      })
    );
  } catch (error) {
    next(error);
  }
});

// GET CURRENT USER
router.get("/me", requireAuth, (req, res) => {
  res.status(200).json({
    success: true,
    user: serializeUser(req.user),
  });
});

// UPDATE PROFILE
router.patch("/me", requireAuth, async (req, res, next) => {
  try {
    const parsed = profileSchema.safeParse(req.body);

    if (!parsed.success) {
      return res.status(400).json({
        success: false,
        message: "Invalid profile details.",
        errors: parsed.error.flatten().fieldErrors,
      });
    }

    const update = { ...parsed.data };

    if (update.skills) {
      update.skills = [
        ...new Set(
          update.skills.map((skill) => skill.trim().toLowerCase()).filter(Boolean)
        ),
      ];
    }

    if (update.skillLevels) {
      update.skillLevels = update.skillLevels.map((item) => ({
        skill: item.skill.trim().toLowerCase(),
        level: item.level,
      }));
    }

    const user = await User.findByIdAndUpdate(
      req.user._id,
      { $set: update },
      { returnDocument: "after", runValidators: true }
    );

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "Account not found.",
      });
    }

    res.json({
      success: true,
      user: serializeUser(user),
    });
  } catch (error) {
    next(error);
  }
});

// LOGOUT
router.post("/logout", requireAuth, (req, res, next) => {
  req.session.destroy((error) => {
    if (error) return next(error);

    res.clearCookie("teamosai.sid", {
      httpOnly: true,
      secure: env.isProduction,
      sameSite: sessionCookieSameSite,
      path: "/",
    });

    return res.status(200).json({
      success: true,
      message: "Logged out successfully.",
    });
  });
});

export default router;
