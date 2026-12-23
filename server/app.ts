import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { compress } from "hono/compress";
import { csrf } from "hono/csrf";
import { sql } from "kysely";
import { authRoutes, meRoutes, whoAsks } from "./modules/auth/routes.ts";
import { libraryRoutes } from "./modules/libraries/routes.ts";
import { dailyRoutes, questionRoutes, runRoutes } from "./modules/runs/routes.ts";
import { wordRoutes } from "./modules/words/routes.ts";
import { db } from "./platform/db.ts";
import { env } from "./platform/env.ts";
import { clientIp, type Env, handleError } from "./platform/http.ts";
import { rateLimit } from "./platform/rate-limit.ts";

const api = new Hono<Env>()
  .use(compress())
  .use(async (c, next) => {
    // Per address, which a whole school may share.
    rateLimit(`all:${clientIp(c)}`, 3000, 60_000);
    await next();
  })
  .use(csrf({ origin: env.PUBLIC_URL }))
  .use(bodyLimit({ maxSize: 200 * 1024 }))
  .use(whoAsks)
  .use(async (c, next) => {
    await next();
    c.header("Cache-Control", "no-store");
  })
  .route("/auth", authRoutes)
  .route("/me", meRoutes)
  .route("/words", wordRoutes)
  .route("/libraries", libraryRoutes)
  .route("/runs", runRoutes)
  .route("/daily", dailyRoutes)
  .route("/questions", questionRoutes);

// What the pages' client is typed by; see app/api.ts.
export type Api = typeof api;

export const app = new Hono()
  .get("/healthz", async (c) => {
    await sql`SELECT 1`.execute(db);
    return c.text("ok");
  })
  .route("/api", api);

app.all("/api/*", (c) => c.json({ error: { code: "not_found", message: "没有这个接口" } }, 404));
app.onError(handleError);
