import { defineConfig, devices } from "@playwright/test";

// The main ways through the site in a real browser, against what `pnpm build` made.
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  use: { baseURL: "http://localhost:3100", trace: "retain-on-failure" },
  projects: [
    { name: "desktop", use: devices["Desktop Chrome"] },
    { name: "phone", use: devices["Pixel 7"] },
    // Twice as long, and they need `playwright install webkit firefox`.
    ...(process.env.EVERY_BROWSER === undefined
      ? []
      : [
          { name: "iphone", use: devices["iPhone 15"] },
          { name: "firefox", use: devices["Desktop Firefox"] },
        ]),
  ],
  webServer: {
    command: "node --env-file=.env e2e/server.ts",
    url: "http://localhost:3100/healthz",
  },
});
