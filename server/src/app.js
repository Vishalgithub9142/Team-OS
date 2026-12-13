import express from "express";
import cors from "cors";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";

import { env } from "../config/env.js";
import { sessionMiddleware } from "../config/session.js";
import {
  noStore,
  sanitizeRequestInput,
  verifyRequestOrigin,
} from "../middlewares/security.js";
import { clientKeyGenerator } from "../middlewares/rateLimit.js";

import authRoutes from "../routes/auth.routes.js";
import workspaceRoutes from "../routes/Workspace.routes.js";
import invitationRoutes from "../routes/invitation.routes.js";
import memberRoutes from "../routes/member.routes.js";
import projectRoutes from "../routes/project.routes.js";
import taskRoutes from "../routes/task.routes.js";
import chatRoutes from "../routes/chat.routes.js";
import aiRoutes from "../routes/ai.routes.js";
import githubRoutes from "../routes/github.routes.js";
import advancedRoutes from "../routes/advanced.routes.js";

const app = express();

if (env.isProduction) {
  app.set("trust proxy", 1);
}

app.disable("x-powered-by");

app.use(
  helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: {
        "default-src": ["'none'"],
        "frame-ancestors": ["'none'"],
      },
    },
    crossOriginResourcePolicy: { policy: "same-site" },
    referrerPolicy: { policy: "no-referrer" },
  })
);

app.use(
  cors({
    origin(origin, callback) {
      // Non-browser tools may omit Origin. Browser calls are checked against
      // the configured allow-list and the CSRF middleware below.
      if (!origin || env.clientOrigins.includes(origin.replace(/\/$/, ""))) {
        return callback(null, true);
      }

      const error = new Error("Origin not allowed by CORS");
      error.status = 403;
      return callback(error);
    },
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Accept"],
    maxAge: 600,
  })
);

app.use(express.json({ limit: "100kb", strict: true }));

app.use(sanitizeRequestInput);
app.use(sessionMiddleware);

// Apply CSRF origin checks and no-store caching to every API response.
app.use("/api", noStore);
app.use("/api", verifyRequestOrigin);
app.use(
  "/api",
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: env.apiRateLimitMax,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    keyGenerator: clientKeyGenerator,
    skip: (req) => req.path === "/health",
    message: {
      success: false,
      message: "Too many requests. Please try again later.",
    },
  })
);

app.get("/api/health", (req, res) => {
  res.json({
    success: true,
    message: "TeamOS AI API is running.",
  });
});

app.use("/api/auth", authRoutes);
app.use("/api/workspaces", workspaceRoutes);
app.use("/api/workspaces", invitationRoutes);
app.use("/api/workspaces", memberRoutes);
app.use("/api/workspaces", projectRoutes);
app.use("/api/workspaces", taskRoutes);
app.use("/api/workspaces", chatRoutes);
app.use("/api/workspaces", aiRoutes);
app.use("/api/workspaces", githubRoutes);
app.use("/api/workspaces", advancedRoutes);

app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: "Route not found.",
  });
});

// Central error handler. Never leak stack traces or provider details to clients.
app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);

  if (error?.type === "entity.parse.failed" || error instanceof SyntaxError) {
    return res.status(400).json({
      success: false,
      message: "Request body must be valid JSON.",
    });
  }

  if (error?.name === "CastError") {
    return res.status(400).json({
      success: false,
      message: "Invalid resource identifier.",
    });
  }

  if (error?.name === "AbortError" || error?.code === "ABORT_ERR") {
    return res.status(504).json({
      success: false,
      message: "The upstream service took too long to respond.",
    });
  }

  if (error?.name === "ValidationError") {
    return res.status(400).json({
      success: false,
      message: "The submitted data is invalid.",
    });
  }

  if (error?.code === 11000) {
    return res.status(409).json({
      success: false,
      message: "This record already exists.",
    });
  }

  const status = Number(error?.status) || 500;

  if (status >= 500) {
    console.error(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`, error);
  }

  return res.status(status).json({
    success: false,
    message:
      status >= 500 ? "Internal server error." : error.message || "Request failed.",
  });
});

export default app;
