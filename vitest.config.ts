import { loadEnv } from "vite";
import { configDefaults, defineConfig } from "vitest/config";

Object.assign(process.env, loadEnv("test", import.meta.dirname, ""), {
  PUBLIC_URL: "http://localhost",
  // Nothing in the tests may reach the model (scripts/model.ts).
  ECNU_API_KEY: "test",
});

export default defineConfig({
  test: {
    globalSetup: "test/global-setup.ts",
    setupFiles: "test/setup.ts",
    exclude: [...configDefaults.exclude, "e2e/**"],
  },
});
