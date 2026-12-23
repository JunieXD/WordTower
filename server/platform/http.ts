import { zValidator } from "@hono/zod-validator";
import type { Context } from "hono";
import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";
import { AppError } from "./errors.ts";
import { log } from "./log.ts";

z.config(z.locales.zhCN());

export type Viewer = { id: number; username: string | null };
// Who a request comes from, null when they aren't signed in.
type Asker = { asker: Viewer | null };
export type Env = { Variables: Asker };

// Lets only people through who are signed in, guests included.
export const signedIn = createMiddleware<{ Variables: Asker & { viewer: Viewer } }>(
  async (c, next) => {
    const { asker } = c.var;
    if (!asker) throw new AppError(401, "signed_out", "请先登录");
    c.set("viewer", asker);
    await next();
  },
);

// And only those with an account. Guests just play.
export const withAccount = createMiddleware<{ Variables: Asker & { viewer: Viewer } }>(
  async (c, next) => {
    const { asker } = c.var;
    if (!asker) throw new AppError(401, "signed_out", "请先登录");
    if (asker.username === null) {
      throw new AppError(403, "account_needed", "先建个账号才能用这个，进度都会留着");
    }
    c.set("viewer", asker);
    await next();
  },
);

function refuse(result: { success: boolean; error?: { issues: { message: string }[] } }) {
  if (result.success) return;
  throw new AppError(400, "invalid_request", result.error?.issues[0]?.message ?? "请求内容不正确");
}

export function body<T extends z.ZodType>(schema: T) {
  return zValidator("json", schema, refuse);
}

export function query<T extends z.ZodType>(schema: T) {
  return zValidator("query", schema, refuse);
}

// PostgreSQL's integer: past it a query would fail instead of finding nothing.
export const Id = z
  .number()
  .int()
  .min(1)
  .max(2 ** 31 - 1);
export const idParam = zValidator("param", z.object({ id: z.coerce.number().pipe(Id) }), refuse);

// Set by the reverse proxy.
export function clientIp(c: Context) {
  return c.req.header("x-real-ip") ?? "local";
}

export function handleError(error: Error, c: Context) {
  if (error instanceof AppError) {
    if (error.retryAfter !== undefined) c.header("Retry-After", String(error.retryAfter));
    return c.json({ error: { code: error.code, message: error.message } }, error.status);
  }
  // Hono's own: a page of another site posting here, or a body that can't be read.
  if (error instanceof HTTPException) {
    return c.json(
      { error: { code: "invalid_request", message: "请求内容的格式不正确" } },
      error.status,
    );
  }
  log("error", "Unhandled error", { error, method: c.req.method, path: c.req.path });
  return c.json({ error: { code: "internal", message: "服务器出错了，请稍后再试" } }, 500);
}
