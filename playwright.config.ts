import { config as loadEnv } from "dotenv";
import { defineConfig, devices } from "@playwright/test";

// Optional: lets e2e cleanup hooks delete the documents they created (publishable key only).
loadEnv({ path: ".env.local", quiet: true });

/**
 * E2E tests run against an already-running app (no webServer block):
 *   E2E_BASE_URL=http://localhost:3000 npx playwright test
 * Screenshots for the README are opt-in:
 *   E2E_SCREENSHOTS=1 npx playwright test --grep @screenshots
 */
export default defineConfig({
  testDir: "./tests/e2e",
  fullyParallel: false,
  // The journey signs the shared demo accounts in and out; keep runs serial.
  workers: 1,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  grepInvert: process.env.E2E_SCREENSHOTS ? undefined : /@screenshots/,
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:3000",
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
