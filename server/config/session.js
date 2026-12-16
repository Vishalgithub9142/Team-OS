import session from "express-session";
import MongoStore from "connect-mongo";

import { env } from "./env.js";

const SESSION_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

// Production deployments often host the client and API on different sites
// (for example Vercel + Render). Browsers only attach cookies to cross-site
// credentialed requests when SameSite=None; Secure is set. State-changing
// requests remain protected by the Origin/Referer check in security.js.
export const sessionCookieSameSite = env.isProduction ? "none" : "strict";

let sessionStore;

if (env.isTest) {
  // Tests must not open a database connection just by importing the app.
  sessionStore = new session.MemoryStore();
} else {
  sessionStore = MongoStore.create({
    mongoUrl: env.mongoUri,
    collectionName: "sessions",
    ttl: SESSION_MAX_AGE_MS / 1000,
    touchAfter: 24 * 60 * 60,
    autoRemove: "native",
  });

  sessionStore.on("error", (error) => {
    console.error("Session store error:", error.message);
  });
}

export const sessionMiddleware = session({
  name: "teamosai.sid",
  secret: env.sessionSecret,
  resave: false,
  saveUninitialized: false,
  rolling: true,
  store: sessionStore,
  cookie: {
    httpOnly: true,
    secure: env.isProduction,
    sameSite: sessionCookieSameSite,
    maxAge: SESSION_MAX_AGE_MS,
    path: "/",
  },
});

export async function closeSessionStore() {
  if (typeof sessionStore?.close !== "function") return;

  // connect-mongo's close() ignores the callback and returns a promise, while
  // express-session's MemoryStore only uses the callback. Support both so
  // graceful shutdown never hangs.
  await new Promise((resolve) => {
    let settled = false;

    const finish = () => {
      if (settled) return;
      settled = true;
      resolve();
    };

    try {
      const result = sessionStore.close(finish);

      if (result && typeof result.then === "function") {
        result.then(finish, finish);
      }
    } catch {
      finish();
    }
  });
}
