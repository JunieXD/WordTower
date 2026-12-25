import { Hono } from "hono";
import { z } from "zod";
import { body, type Env, Id, idParam, query, signedIn, withAccount } from "../../platform/http.ts";
import { rateLimit } from "../../platform/rate-limit.ts";
import { answersAbout } from "../runs/history.ts";
import * as words from "./service.ts";

export const wordRoutes = new Hono<Env>()
  .get("/", withAccount, query(z.object({ q: z.string().trim().min(1).max(40) })), async (c) => {
    rateLimit(`words:${c.var.viewer.id}`, 60, 60_000);
    return c.json(await words.search(c.req.valid("query").q));
  })
  .get(
    "/look",
    signedIn,
    query(
      z.object({
        word: z.string().min(1).max(40),
        // The question it stands in.
        question: z.coerce.number().pipe(Id).optional(),
      }),
    ),
    async (c) => {
      rateLimit(`look:${c.var.viewer.id}`, 60, 60_000);
      const { word, question } = c.req.valid("query");
      return c.json(await words.lookUp(c.var.viewer.id, word, question));
    },
  )
  .get(
    "/met",
    signedIn,
    query(
      z.object({
        only: z.enum(words.STANDINGS).optional(),
        // The last word of the page before, and when that is due.
        after: z.coerce.number().pipe(Id).optional(),
        due: z.iso.datetime().optional(),
      }),
    ),
    async (c) => {
      const { only, after, due } = c.req.valid("query");
      const last = after !== undefined && due !== undefined ? { id: after, dueAt: due } : undefined;
      return c.json(await words.metWords(c.var.viewer.id, only, last));
    },
  )
  .get("/met/:id", signedIn, idParam, async (c) =>
    c.json(await answersAbout(c.var.viewer.id, c.req.valid("param").id)),
  )
  .put("/met/:id/known", signedIn, idParam, body(z.object({ known: z.boolean() })), async (c) => {
    await words.setKnown(c.var.viewer.id, c.req.valid("param").id, c.req.valid("json").known);
    return c.json({ ok: true });
  })
  .post(
    "/recognize",
    withAccount,
    body(
      z.object({ words: z.array(z.string().max(60)).min(1).max(2000, "一次最多识别 2000 个单词") }),
    ),
    async (c) => {
      rateLimit(`words:${c.var.viewer.id}`, 60, 60_000);
      return c.json(await words.recognize(c.req.valid("json").words));
    },
  );
