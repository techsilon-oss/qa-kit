/**
 * Playwright: browser tests. Installed by /qa-init from techsilon-oss/qa-kit
 * only when the repo had no Playwright config. This file is yours: change it.
 *
 * Environment:
 *   E2E_BASE_URL          Test this URL (for example a preview deployment).
 *                         Not set: start the local dev server below.
 *   E2E_PASSWORD          The password of the test accounts (e2e/support/accounts.ts).
 *                         Not set: tests that start signed in skip.
 *   E2E_REQUIRE_ACCOUNTS  "true": a missing password or a failed sign-in fails the run.
 *                         Set it in CI, so a signed-in test cannot skip without notice.
 *
 * Tiers: `npm run test:e2e:smoke` runs the tests tagged @smoke;
 * `npm run test:e2e:nightly` runs everything except @extended.
 */
import { defineConfig, devices } from "@playwright/test";

const CI = !!process.env.CI;

// The local dev server. Change the command and the port to your app's.
const DEV_SERVER = { command: "npm run dev", url: "http://localhost:3000" };
const BASE_URL = process.env.E2E_BASE_URL || DEV_SERVER.url;

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  forbidOnly: CI,
  // One retry shows a flaky test as "flaky" in the report. Fix or quarantine
  // a flaky test within one working day (docs/features/README.md).
  retries: CI ? 1 : 0,
  reporter: CI
    ? [["list"], ["html", { open: "never" }], ["junit", { outputFile: "test-results/e2e-junit.xml" }]]
    : [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: BASE_URL,
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [
    // Signs in each test account once per run and saves its session (e2e/.auth/).
    { name: "setup", testMatch: /auth\.setup\.ts$/, use: devices["Desktop Chrome"] },
    { name: "chromium", testMatch: /\.spec\.ts$/, use: devices["Desktop Chrome"], dependencies: ["setup"] },
  ],
  webServer: process.env.E2E_BASE_URL
    ? undefined
    : { command: DEV_SERVER.command, url: DEV_SERVER.url, reuseExistingServer: !CI, timeout: 180_000 },
});
