import { Hono } from "hono";
import { z } from "zod";
import { BLESSING_IDS } from "../../../shared/cast.ts";
import { dayBefore, dayOf } from "../../../shared/day.ts";
import { Answer } from "../../../shared/schemas.ts";
import {
  body,
  type Env,
  Id,
  idParam,
  Looking,
  param,
  PathId,
  query,
  signedIn,
  withAccount,
} from "../../platform/http.ts";
import { rateLimit } from "../../platform/rate-limit.ts";
import { giveFeedback } from "../questions/feedback.ts";
import { answerIn, dailyOverview, history, mistakes, runDetail } from "./history.ts";
import { bestiary } from "./monsters.ts";
import * as moves from "./moves.ts";
import * as runs from "./service.ts";

const No = z.number().int().min(1);

export const runRoutes = new Hono<Env>()
  .post("/", signedIn, body(z.object({ daily: z.boolean() })), async (c) => {
    rateLimit(`enter:${c.var.viewer.id}`, 60, 60_000);
    return c.json(await runs.enter(c.var.viewer, c.req.valid("json").daily));
  })
  .post(
    "/:id/answers",
    signedIn,
    idParam,
    body(
      z.object({
        no: No,
        answer: Answer,
        // How long the question was in front of them, in milliseconds.
        ms: z.number().int().min(0).optional(),
      }),
    ),
    async (c) => {
      const { viewer } = c.var;
      // Nobody reads and answers faster than this for long.
      rateLimit(`answer:${viewer.id}`, 45, 60_000);
      const { no, answer, ms } = c.req.valid("json");
      return c.json(await runs.answer(viewer, c.req.valid("param").id, no, answer, ms));
    },
  )
  .post("/:id/skill", signedIn, idParam, body(z.object({ no: No })), async (c) => {
    const { viewer } = c.var;
    rateLimit(`move:${viewer.id}`, 60, 60_000);
    return c.json(await moves.skill(viewer, c.req.valid("param").id, c.req.valid("json").no));
  })
  .post(
    "/:id/rest",
    signedIn,
    idParam,
    body(
      z.object({
        no: No,
        what: z.discriminatedUnion("type", [
          z.object({ type: z.literal("take"), blessing: z.enum(BLESSING_IDS) }),
          z.object({ type: z.literal("change"), changes: z.number().int().min(0) }),
          z.object({ type: z.literal("potion") }),
        ]),
      }),
    ),
    async (c) => {
      const { viewer } = c.var;
      rateLimit(`move:${viewer.id}`, 60, 60_000);
      const { no, what } = c.req.valid("json");
      return c.json(await moves.rest(viewer, c.req.valid("param").id, no, what));
    },
  )
  .get(
    "/",
    signedIn,
    query(z.object({ before: z.coerce.number().pipe(Id).optional() })),
    async (c) => c.json(await history(c.var.viewer.id, c.req.valid("query").before)),
  )
  .get(
    "/mistakes",
    signedIn,
    query(z.object({ before: z.iso.datetime().optional(), q: Looking })),
    async (c) => {
      const { id } = c.var.viewer;
      rateLimit(`mistakes:${id}`, 60, 60_000);
      const { before, q } = c.req.valid("query");
      return c.json(await mistakes(id, before, q));
    },
  )
  .get("/:id", signedIn, idParam, async (c) =>
    c.json(await runDetail(c.var.viewer.id, c.req.valid("param").id)),
  )
  .post("/:id/end", signedIn, idParam, async (c) =>
    c.json(await moves.end(c.var.viewer, c.req.valid("param").id)),
  )
  .get("/:id/answers/:no", signedIn, param(z.object({ id: PathId, no: PathId })), async (c) => {
    const { id, no } = c.req.valid("param");
    return c.json(await answerIn(c.var.viewer.id, id, no));
  });

export const dailyRoutes = new Hono<Env>().get(
  "/",
  query(z.object({ day: z.enum(["today", "yesterday"]).default("today") })),
  async (c) => {
    const now = new Date();
    const day = c.req.valid("query").day === "today" ? now : dayBefore(now);
    return c.json(await dailyOverview(c.var.asker?.id ?? null, dayOf(day)));
  },
);

export const monsterRoutes = new Hono<Env>().get("/", signedIn, async (c) =>
  c.json(await bestiary(c.var.viewer.id)),
);

export const questionRoutes = new Hono<Env>().put(
  "/:id/feedback",
  withAccount,
  idParam,
  body(
    z
      .object({
        rating: z.number().int().min(1).max(5).optional(),
        report: z
          .string()
          .trim()
          .min(1, "请说明题目存在的问题")
          .max(300, "最多 300 个字")
          .optional(),
      })
      .refine(
        (value) => value.rating !== undefined || value.report !== undefined,
        "没有可提交的内容",
      ),
  ),
  async (c) => {
    const { id } = c.var.viewer;
    rateLimit(`feedback:${id}`, 30, 24 * 60 * 60_000);
    await giveFeedback(id, c.req.valid("param").id, c.req.valid("json"));
    return c.json({ ok: true });
  },
);
