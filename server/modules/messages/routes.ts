import { Hono } from "hono";
import { z } from "zod";
import { db } from "../../platform/db.ts";
import { body, clientIp, type Env } from "../../platform/http.ts";
import { rateLimit } from "../../platform/rate-limit.ts";

const DAY = 24 * 3_600_000;

// What people want to tell whoever runs the site, signed in or not.
export const messageRoutes = new Hono<Env>().post(
  "/",
  body(z.object({ text: z.string().trim().min(1, "写点什么吧").max(500, "最多 500 个字") })),
  async (c) => {
    const { asker } = c.var;
    // An address may be shared by a school.
    rateLimit(`message:${clientIp(c)}`, 50, DAY);
    if (asker) rateLimit(`message:${asker.id}`, 5, DAY);
    await db
      .insertInto("messages")
      .values({ user_id: asker?.id ?? null, text: c.req.valid("json").text })
      .execute();
    return c.json({ ok: true });
  },
);
