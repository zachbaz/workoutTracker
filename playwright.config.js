import { defineConfig } from "@playwright/test";

const port = 4173;
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 20000,
  expect: { timeout: 5000 },
  fullyParallel: true,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: `http://127.0.0.1:${port}`,
    viewport: { width: 390, height: 780 },
    // CI installs Playwright's Chromium; locally fall back to an installed Chrome so no browser download is needed.
    ...(process.env.CI || process.env.PW_BUNDLED ? {} : { channel: "chrome" }),
    trace: "retain-on-failure"
  },
  webServer: { command: `node tools/serve.mjs ${port}`, url: `http://127.0.0.1:${port}`, reuseExistingServer: !process.env.CI }
});
