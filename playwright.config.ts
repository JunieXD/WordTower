import { defineConfig, devices } from "@playwright/test";

// The main ways through the site in a real browser, against what `pnpm build` made.
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  use: { baseURL: "http://localhost:3100", trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: devices["Desktop Chrome"] },
    { name: "phone", use: devices["Pixel 7"] },
  ],
  webServer: {
    command: "node --env-file=.env e2e/server.ts",
    url: "http://localhost:3100/healthz",
  },
});
