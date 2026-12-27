import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "tests",
  testMatch: "**/*.pw.ts",
  use: {
    channel: "chrome",
    baseURL: "http://127.0.0.1:43129",
    viewport: { width: 1440, height: 900 },
  },
  webServer: {
    command: "npm run dev",
    url: "http://127.0.0.1:43129",
    reuseExistingServer: true,
  },
});
