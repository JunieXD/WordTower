import { type Context, Hono } from "hono";
import { deleteCookie, getCookie, setCookie } from "hono/cookie";
import { createMiddleware } from "hono/factory";
import { z } from "zod";
import { HERO_IDS } from "../../../shared/cast.ts";
import { env } from "../../platform/env.ts";
import { body, clientIp, type Env, signedIn, withAccount } from "../../platform/http.ts";
import { rateLimit } from "../../platform/rate-limit.ts";
import { choose } from "./heroes.ts";
import { profileOf, upgrade } from "./profile.ts";
import * as auth from "./service.ts";

const COOKIE = "wt_session";
const MINUTE = 60_000;
// New guests, and new accounts, from one address in a day. A few classes may share one.
const NEW_PEOPLE = 200;
const DAY = 24 * 60 * MINUTE;

function remember(c: Context, token: string) {
  setCookie(c, COOKIE, token, {
    httpOnly: true,
    secure: env.PUBLIC_URL.startsWith("https:"),
    sameSite: "Lax",
    path: "/",
    maxAge: auth.SESSION_DAYS * 86_400,
  });
}

// Who the cookie says a request comes from. A session in use lasts, and its cookie with it.
async function askerOf(c: Context) {
  const token = getCookie(c, COOKIE);
  const session = token ? await auth.viewerOf(token) : null;
  if (token && session?.renewed) remember(c, token);
  return session?.viewer ?? null;
}

// Finds out who is asking, for every request to the API.
export const whoAsks = createMiddleware<Env>(async (c, next) => {
  c.set("asker", await askerOf(c));
  await next();
});

// Whoever is signed in has no use for the title screen.
export const skipTitle = createMiddleware(async (c, next) => {
  if (await askerOf(c)) return c.redirect("/home");
  await next();
  return undefined;
});

const Password = z.string().min(6, "密码至少 6 位").max(100, "密码过长");
const Username = z
  .string()
  .trim()
  .regex(
    /^[\p{Script=Han}A-Za-z0-9_-]{2,20}$/u,
    "用户名须为 2 到 20 个字符，可以使用中文、字母、数字、_ 和 -",
  )
  // It shows in the ranking.
  .refine((name) => !/^(?:admin|root|system|wordtower|官方|管理员|客服|系统|游客)/i.test(name), {
    error: "该用户名不可使用，请更换",
  });
const Account = z.object({ username: Username, password: Password });
// Whatever was typed: a name that can't exist is simply wrong.
const Credentials = z.object({
  username: z.string().trim().min(1, "请填写用户名").max(100),
  password: z.string().min(1, "请填写密码").max(100),
});

export const authRoutes = new Hono<Env>()
  .post("/register", body(Account), async (c) => {
    rateLimit(`new:${clientIp(c)}`, NEW_PEOPLE, DAY);
    const viewer = await auth.register(c.req.valid("json"));
    remember(c, await auth.startSession(viewer.id));
    return c.json(await profileOf(viewer), 201);
  })
  .post("/login", body(Credentials), async (c) => {
    const account = c.req.valid("json");
    rateLimit(`login:${clientIp(c)}`, 100, 10 * MINUTE);
    rateLimit(`login:${account.username.toLowerCase()}`, 10, 10 * MINUTE);
    const { viewer, token } = await auth.login(account);
    remember(c, token);
    return c.json(await profileOf(viewer));
  })
  .post("/guest", async (c) => {
    rateLimit(`guest:${clientIp(c)}`, NEW_PEOPLE, DAY);
    const viewer = await auth.newGuest();
    remember(c, await auth.startSession(viewer.id));
    return c.json(await profileOf(viewer), 201);
  })
  .post("/claim", signedIn, body(Account), async (c) => {
    rateLimit(`new:${clientIp(c)}`, NEW_PEOPLE, DAY);
    return c.json(await profileOf(await auth.claim(c.var.viewer.id, c.req.valid("json"))));
  })
  .post("/logout", async (c) => {
    const token = getCookie(c, COOKIE);
    if (token) await auth.endSession(token);
    deleteCookie(c, COOKIE, { path: "/" });
    return c.json({ ok: true });
  });

export const meRoutes = new Hono<Env>()
  .post(
    "/password",
    withAccount,
    body(z.object({ now: z.string().max(100), next: Password })),
    async (c) => {
      const { id } = c.var.viewer;
      rateLimit(`password:${id}`, 10, 10 * MINUTE);
      await auth.changePassword(id, c.req.valid("json"), getCookie(c, COOKIE) ?? "");
      return c.json({ ok: true });
    },
  )
  .put("/name", withAccount, body(z.object({ username: Username })), async (c) => {
    const { id } = c.var.viewer;
    rateLimit(`name:${id}`, 20, 10 * MINUTE);
    return c.json(await profileOf(await auth.rename(id, c.req.valid("json").username)));
  })
  .get("/", async (c) => {
    const { asker } = c.var;
    return c.json(asker ? await profileOf(asker) : null);
  })
  .post(
    "/upgrade",
    signedIn,
    body(z.object({ stat: z.enum(["hp", "attack", "crit"]) })),
    async (c) => c.json(await upgrade(c.var.viewer, c.req.valid("json").stat)),
  )
  .put("/hero", signedIn, body(z.object({ hero: z.enum(HERO_IDS) })), async (c) =>
    c.json(await choose(c.var.viewer, c.req.valid("json").hero)),
  );
