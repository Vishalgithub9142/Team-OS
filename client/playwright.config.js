import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  timeout: 30_000,
  use: {
    baseURL: "http://localhost:5174",
    trace: "retain-on-failure",
  },
  webServer: [
    {
      command: "npm run dev",
      cwd: "../server",
      url: "http://localhost:5001/api/health",
      timeout: 120_000,
      reuseExistingServer: false,
      env: {
        PORT: "5001",
        CLIENT_URL: "http://localhost:5174",
        AUTH_RATE_LIMIT_MAX: "1000",
        EMAIL_TEST_MODE: "true",
      },
    },
    {
      command: "npm run dev -- --mode e2e --host 127.0.0.1 --port 5174",
      url: "http://localhost:5174",
      timeout: 120_000,
      reuseExistingServer: false,
      env: {},
    },
  ],
});
