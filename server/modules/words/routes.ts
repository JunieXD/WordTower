import { Hono } from "hono";
import { z } from "zod";
import { body, type Env, idParam, query, signedIn, withAccount } from "../../platform/http.ts";
import { rateLimit } from "../../platform/rate-limit.ts";
import { answersAbout } from "../runs/history.ts";
import * as words from "./service.ts";

export const wordRoutes = new Hono<Env>()
  .get("/", withAccount, query(z.object({ q: z.string().trim().min(1).max(40) })), async (c) => {
    rateLimit(`words:${c.var.viewer.id}`, 60, 60_000);
    return c.json(await words.search(c.req.valid("query").q));
  })
  .get("/look", signedIn, query(z.object({ word: z.string().min(1).max(40) })), async (c) => {
    rateLimit(`look:${c.var.viewer.id}`, 60, 60_000);
    return c.json(await words.lookUp(c.var.viewer.id, c.req.valid("query").word));
  })
  .get(
    "/met",
    signedIn,
    query(
      z.object({
        only: z.enum(words.STANDINGS).optional(),
        skip: z.coerce.number().int().min(0).max(100_000).default(0),
      }),
    ),
    async (c) => {
      const { only, skip } = c.req.valid("query");
      return c.json(await words.metWords(c.var.viewer.id, only, skip));
    },
  )
  .get("/met/:id", signedIn, idParam, async (c) =>
    c.json(await answersAbout(c.var.viewer.id, c.req.valid("param").id)),
  )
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
