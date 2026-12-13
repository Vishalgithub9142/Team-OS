import { env } from "../config/env.js";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

function originFromReferer(referer) {
  if (!referer) return null;

  try {
    return new URL(referer).origin;
  } catch {
    return null;
  }
}

/**
 * CSRF defence for a cookie-authenticated API.
 *
 * State-changing requests must originate from an allowed browser origin.
 * Requests without Origin/Referer are only accepted outside production so
 * local curl/Postman tooling keeps working. Production clients must send an
 * Origin header, which browsers do automatically.
 */
export function verifyRequestOrigin(req, res, next) {
  if (SAFE_METHODS.has(req.method)) return next();

  const origin = req.get("Origin");
  const candidate = origin || originFromReferer(req.get("Referer"));

  if (!candidate) {
    if (env.isProduction) {
      return res.status(403).json({
        success: false,
        message: "Request origin is required.",
      });
    }

    return next();
  }

  if (env.clientOrigins.includes(candidate.replace(/\/$/, ""))) {
    return next();
  }

  return res.status(403).json({
    success: false,
    message: "Request origin is not allowed.",
  });
}

// Prototype-pollution keys must never be copied into a sanitized object.
const UNSAFE_KEYS = new Set(["__proto__", "constructor", "prototype"]);

/**
 * Removes Mongo operator keys ($gt, $where, ...) and dotted keys from any
 * incoming object. Zod still validates every route payload; this is a
 * defence-in-depth layer against NoSQL operator injection.
 */
export function sanitizeMongoInput(value) {
  if (Array.isArray(value)) return value.map(sanitizeMongoInput);

  if (value && typeof value === "object" && !(value instanceof Date)) {
    const clean = {};

    for (const [key, child] of Object.entries(value)) {
      if (
        key.startsWith("$") ||
        key.includes(".") ||
        UNSAFE_KEYS.has(key)
      ) {
        continue;
      }

      clean[key] = sanitizeMongoInput(child);
    }

    return clean;
  }

  return value;
}

export function sanitizeRequestInput(req, res, next) {
  if (req.body && typeof req.body === "object") {
    req.body = sanitizeMongoInput(req.body);
  }

  // Express 5 exposes req.query as a prototype getter that re-parses the URL
  // on every access, so mutating the returned object has no effect. Shadow the
  // getter with a sanitized own property instead.
  if (req.query && typeof req.query === "object") {
    const cleanQuery = sanitizeMongoInput(req.query);

    Object.defineProperty(req, "query", {
      value: cleanQuery,
      writable: true,
      enumerable: true,
      configurable: true,
    });
  }

  next();
}

export function noStore(req, res, next) {
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("Pragma", "no-cache");
  next();
}
