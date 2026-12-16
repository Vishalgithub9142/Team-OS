import "dotenv/config";

function parseOrigins(value = "") {
  return [
    ...new Set(
      String(value)
        .split(",")
        .map((origin) => origin.trim().replace(/\/$/, ""))
        .filter(Boolean)
    ),
  ];
}

function numberFromEnv(name, fallback) {
  const parsed = Number(process.env[name]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

const nodeEnv = process.env.NODE_ENV || "development";
const clientOrigins = parseOrigins(process.env.CLIENT_URL);

export const env = Object.freeze({
  nodeEnv,
  isProduction: nodeEnv === "production",
  isTest: nodeEnv === "test",
  port: numberFromEnv("PORT", 5000),
  mongoUri: process.env.MONGODB_URI || "",
  sessionSecret: process.env.SESSION_SECRET || "",
  clientOrigins,
  primaryClientOrigin: clientOrigins[0] || "http://localhost:5173",
  authRateLimitMax: numberFromEnv("AUTH_RATE_LIMIT_MAX", 10),
  apiRateLimitMax: numberFromEnv("API_RATE_LIMIT_MAX", 600),
  aiRateLimitMax: numberFromEnv("AI_RATE_LIMIT_MAX", 40),
  emailTestMode: process.env.EMAIL_TEST_MODE === "true",
});

export function assertRuntimeEnv() {
  const problems = [];

  if (!env.mongoUri) problems.push("MONGODB_URI is missing.");
  if (!env.sessionSecret) {
    problems.push("SESSION_SECRET is missing.");
  } else if (env.sessionSecret.length < 32) {
    problems.push("SESSION_SECRET must be at least 32 characters.");
  }
  if (env.clientOrigins.length === 0) {
    problems.push("CLIENT_URL must contain at least one allowed origin.");
  }
  if (env.emailTestMode && env.isProduction) {
    problems.push("EMAIL_TEST_MODE must not be enabled in production.");
  }
  if (env.isProduction) {
    for (const origin of env.clientOrigins) {
      if (!origin.startsWith("https://")) {
        problems.push(
          `CLIENT_URL origins must use https:// in production (got "${origin}").`
        );
      }
    }
  }

  if (problems.length > 0) {
    throw new Error(`Invalid server configuration:\n- ${problems.join("\n- ")}`);
  }
}
