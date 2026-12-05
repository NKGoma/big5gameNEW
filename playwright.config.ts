import { defineConfig, devices } from "@playwright/test";
import { E2E_APP_PORT, E2E_DATA_DIR, E2E_SERVER_PORT } from "./e2e/env.ts";

export default defineConfig({
  testDir: "./e2e",
  timeout: 90_000,
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://localhost:${E2E_APP_PORT}`,
    trace: "off",
  },
  projects: [
    { name: "desktop", use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 800 } } },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: [
    {
      command: `npm run dev -w @little-worlds/museum -- --port ${E2E_APP_PORT} --strictPort`,
      url: `http://localhost:${E2E_APP_PORT}`,
      reuseExistingServer: !process.env.CI,
      stdout: "ignore",
    },
    {
      command: `npx tsx server/src/main.ts`,
      url: `http://127.0.0.1:${E2E_SERVER_PORT}/health`,
      reuseExistingServer: !process.env.CI,
      env: {
        PORT: String(E2E_SERVER_PORT),
        DATA_DIR: E2E_DATA_DIR,
        ALLOWED_ORIGINS: `http://localhost:${E2E_APP_PORT}`,
        RATE_LIMIT_PER_MIN: "100000",
      },
      stdout: "ignore",
    },
  ],
});
