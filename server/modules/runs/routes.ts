import { Hono } from "hono";
import { z } from "zod";
import { Answer } from "../../../shared/schemas.ts";
import { AppError } from "../../platform/errors.ts";
import { body, type Env, Id, idParam, query, signedIn } from "../../platform/http.ts";
import { LlmError } from "../../platform/llm.ts";
import { rateLimit } from "../../platform/rate-limit.ts";
import { giveFeedback } from "../questions/feedback.ts";
import { dailyOverview, history, runDetail } from "./history.ts";
import * as runs from "./service.ts";

export const runRoutes = new Hono<Env>()
  .post("/", signedIn, body(z.object({ daily: z.boolean() })), async (c) => {
    rateLimit(`enter:${c.var.viewer.id}`, 60, 60_000);
    return c.json(await runs.enter(c.var.viewer.id, c.req.valid("json").daily));
  })
  .post(
    "/:id/answers",
    signedIn,
    idParam,
    body(z.object({ no: z.number().int().min(1), answer: Answer })),
    async (c) => {
      const { id } = c.var.viewer;
      rateLimit(`answer:${id}`, 120, 60_000);
      const { no, answer } = c.req.valid("json");
      return c.json(await runs.answer(id, c.req.valid("param").id, no, answer));
    },
  )
  .post(
    "/:id/comment",
    signedIn,
    idParam,
    body(z.object({ no: z.number().int().min(1) })),
    async (c) => {
      const { id } = c.var.viewer;
      rateLimit(`comment:${id}`, 20, 60_000);
      const written = await runs
        .comment(id, c.req.valid("param").id, c.req.valid("json").no)
        .catch((error: unknown) => {
          if (!(error instanceof LlmError)) throw error;
          throw new AppError(503, "commenter_away", "点评没有写出来", { cause: error });
        });
      return c.json(written);
    },
  )
  .get(
    "/",
    signedIn,
    query(z.object({ before: z.coerce.number().pipe(Id).optional() })),
    async (c) => c.json(await history(c.var.viewer.id, c.req.valid("query").before)),
  )
  .get("/:id", signedIn, idParam, async (c) =>
    c.json(await runDetail(c.var.viewer.id, c.req.valid("param").id)),
  );

export const dailyRoutes = new Hono<Env>().get("/", async (c) =>
  c.json(await dailyOverview(c.var.asker?.id ?? null)),
);

export const questionRoutes = new Hono<Env>().put(
  "/:id/feedback",
  signedIn,
  idParam,
  body(
    z
      .object({
        rating: z.number().int().min(1).max(5).optional(),
        report: z
          .string()
          .trim()
          .min(1, "写一下哪里有问题")
          .max(300, "反馈最多 300 个字")
          .optional(),
      })
      .refine(
        (value) => value.rating !== undefined || value.report !== undefined,
        "没有要提交的内容",
      ),
  ),
  async (c) => {
    await giveFeedback(c.var.viewer.id, c.req.valid("param").id, c.req.valid("json"));
    return c.json({ ok: true });
  },
);
