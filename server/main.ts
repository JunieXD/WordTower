import { existsSync } from "node:fs";
import { serve } from "@hono/node-server";
import { app } from "./app.ts";
import { clearSessions } from "./modules/auth/service.ts";
import { fillQuestions } from "./modules/questions/fill.ts";
import { db } from "./platform/db.ts";
import { env } from "./platform/env.ts";
import { log } from "./platform/log.ts";
import { migrate } from "./platform/migrate.ts";
import { every } from "./platform/schedule.ts";
import { PAGES, servePages } from "./platform/static.ts";

await migrate();
if (existsSync(PAGES)) app.get("*", await servePages());
else log("warn", "No built pages: serving only the API");

const server = serve({ fetch: app.fetch, port: env.PORT }, ({ port }) =>
  log("info", "Listening", { port }),
);

every(6 * 3_600_000, "Clearing sessions", clearSessions);
if (env.FILL_QUESTIONS) {
  every(20_000, "Writing questions", async () => {
    while (await fillQuestions());
  });
}

// Finishes what is being answered, then goes.
function stop() {
  log("info", "Stopping");
  server.close(() => void db.destroy().then(() => process.exit(0)));
  setTimeout(() => process.exit(0), 8_000).unref();
}
process.on("SIGTERM", stop);
process.on("SIGINT", stop);
