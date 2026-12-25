import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { compress } from "hono/compress";
import { csrf } from "hono/csrf";
import { sql } from "kysely";
import { z } from "zod";
import { authRoutes, meRoutes, whoAsks } from "./modules/auth/routes.ts";
import { libraryRoutes } from "./modules/libraries/routes.ts";
import { messageRoutes } from "./modules/messages/routes.ts";
import { dailyRoutes, monsterRoutes, questionRoutes, runRoutes } from "./modules/runs/routes.ts";
import { wordRoutes } from "./modules/words/routes.ts";
import { db } from "./platform/db.ts";
import { env } from "./platform/env.ts";
import { body, clientIp, type Env, handleError } from "./platform/http.ts";
import { log } from "./platform/log.ts";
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
  .route("/monsters", monsterRoutes)
  .route("/questions", questionRoutes)
  .route("/messages", messageRoutes)
  // What went wrong in someone's browser (app/report.ts).
  .post(
    "/trouble",
    body(
      z.object({
        message: z.string().max(500),
        stack: z.string().max(2000),
        page: z.string().max(200),
      }),
    ),
    (c) => {
      rateLimit(`trouble:${clientIp(c)}`, 20, 3_600_000);
      const agent = c.req.header("user-agent");
      log("warn", "In a browser", { ...c.req.valid("json"), agent });
      return c.json({ ok: true });
    },
  );

// What the pages' client is typed by; see app/api.ts.
export type Api = typeof api;

export const app = new Hono()
  .get("/healthz", async (c) => {
    await sql`SELECT 1`.execute(db);
    return c.text("ok");
  })
  .route("/api", api);

app.all("/api/*", (c) => c.json({ error: { code: "not_found", message: "接口不存在" } }, 404));
app.onError(handleError);
