import http from "node:http";
import mongoose from "mongoose";
import { Server as SocketServer } from "socket.io";

import app from "./app.js";
import { connectDB } from "../config/db.js";
import { assertRuntimeEnv, env } from "../config/env.js";
import { closeSessionStore, sessionMiddleware } from "../config/session.js";
import Membership from "../models/Membership.js";
import Project from "../models/Project.js";
import User from "../models/Users.js";

async function startServer() {
  assertRuntimeEnv();
  await connectDB();

  const httpServer = http.createServer(app);
  const io = new SocketServer(httpServer, {
    cors: {
      origin: env.clientOrigins,
      credentials: true,
      methods: ["GET", "POST"],
    },
    maxHttpBufferSize: 1e5,
    pingTimeout: 30_000,
    pingInterval: 25_000,
  });

  // Authenticate the Socket.IO handshake with the same session cookie the REST
  // API uses. Unauthenticated sockets are never allowed to join rooms.
  io.engine.use(sessionMiddleware);
  io.use(async (socket, next) => {
    try {
      const userId = socket.request.session?.userId;
      if (!userId) return next(new Error("unauthorized"));

      const user = await User.findById(userId).select("name email");
      if (!user) return next(new Error("unauthorized"));

      socket.user = user;
      return next();
    } catch (error) {
      return next(new Error("unauthorized"));
    }
  });

  io.on("connection", (socket) => {
    let projectRoom = null;

    // Lightweight per-socket flood guard for join/typing events.
    let eventBudget = 60;
    const budgetTimer = setInterval(() => {
      eventBudget = 60;
    }, 60_000);
    budgetTimer.unref?.();

    const spendBudget = () => {
      if (eventBudget <= 0) return false;
      eventBudget -= 1;
      return true;
    };

    socket.on("join", async (payload = {}, acknowledge) => {
      const reply = typeof acknowledge === "function" ? acknowledge : () => {};
      try {
        if (!spendBudget()) {
          return reply({ ok: false, message: "Too many socket events." });
        }

        const workspaceId = String(payload.workspaceId || "");
        const projectId = payload.projectId ? String(payload.projectId) : null;

        if (!mongoose.isValidObjectId(workspaceId)) {
          return reply({ ok: false, message: "Invalid workspace." });
        }

        const membership = await Membership.findOne({
          workspaceId,
          userId: socket.user._id,
          status: "active",
        });

        if (!membership) {
          return reply({ ok: false, message: "Not a workspace member." });
        }

        if (projectId) {
          if (!mongoose.isValidObjectId(projectId)) {
            return reply({ ok: false, message: "Invalid project." });
          }

          const project = await Project.findOne({
            _id: projectId,
            workspaceId,
          }).select("_id");

          if (!project) {
            return reply({ ok: false, message: "Project not found." });
          }
        }

        if (projectRoom) socket.leave(projectRoom);
        socket.leave(`workspace:${workspaceId}`);
        projectRoom = projectId ? `project:${projectId}` : null;
        if (projectRoom) {
          socket.join(projectRoom);
        } else {
          socket.join(`workspace:${workspaceId}`);
        }

        return reply({ ok: true, workspaceId, projectId });
      } catch (error) {
        console.error("Socket join failed:", error);
        return reply({ ok: false, message: "Unable to join workspace." });
      }
    });

    socket.on("typing", (payload = {}) => {
      if (!projectRoom || !spendBudget()) return;
      if (payload.projectId && `project:${payload.projectId}` !== projectRoom) return;

      socket.to(projectRoom).emit("typing", {
        userId: socket.user._id,
        name: socket.user.name,
        projectId: projectRoom.split(":")[1],
      });
    });

    socket.on("disconnect", () => {
      clearInterval(budgetTimer);
    });
  });

  app.set("io", io);

  httpServer.listen(env.port, () => {
    console.log(`TeamOS AI server running on port ${env.port}`);
  });

  let shuttingDown = false;

  async function shutdown(signal, exitCode = 0) {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(`Received ${signal}. Shutting down gracefully...`);

    io.close();
    await new Promise((resolve) => httpServer.close(resolve));
    await mongoose.disconnect().catch(() => {});
    await closeSessionStore().catch(() => {});
    process.exit(exitCode);
  }

  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("unhandledRejection", (reason) => {
    console.error("Unhandled promise rejection:", reason);
  });
  process.on("uncaughtException", (error) => {
    console.error("Uncaught exception:", error);
    shutdown("uncaughtException", 1);
  });

  return { httpServer, io };
}

startServer().catch((error) => {
  console.error("Server startup failed:", error);
  process.exit(1);
});
