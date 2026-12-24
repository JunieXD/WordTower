import { Hono } from "hono";
import { z } from "zod";
import { body, type Env, Id, idParam, signedIn, withAccount } from "../../platform/http.ts";
import { MOST_WORDS } from "../../../shared/limits.ts";
import * as libraries from "./service.ts";

const Name = z.string().trim().min(1, "给词库起个名字").max(30, "名字最多 30 个字");

export const libraryRoutes = new Hono<Env>()
  .get("/", signedIn, async (c) => c.json(await libraries.listLibraries(c.var.viewer.id)))
  .put("/selected", signedIn, body(z.object({ ids: z.array(Id).max(60) })), async (c) =>
    c.json(await libraries.selectLibraries(c.var.viewer.id, c.req.valid("json").ids)),
  )
  .put("/notebook/:id", withAccount, idParam, async (c) => {
    await libraries.noteWord(c.var.viewer.id, c.req.valid("param").id);
    return c.json({ ok: true });
  })
  .post("/", withAccount, body(z.object({ name: Name })), async (c) =>
    c.json(await libraries.createLibrary(c.var.viewer.id, c.req.valid("json").name), 201),
  )
  .get("/:id", withAccount, idParam, async (c) =>
    c.json(await libraries.ownLibrary(c.var.viewer.id, c.req.valid("param").id)),
  )
  .put(
    "/:id",
    withAccount,
    idParam,
    body(
      z.object({
        name: Name,
        wordIds: z.array(Id).max(MOST_WORDS, `一个词库最多 ${MOST_WORDS} 个词`),
      }),
    ),
    async (c) => {
      await libraries.updateLibrary(c.var.viewer.id, c.req.valid("param").id, c.req.valid("json"));
      return c.json({ ok: true });
    },
  )
  .delete("/:id", withAccount, idParam, async (c) => {
    await libraries.removeLibrary(c.var.viewer.id, c.req.valid("param").id);
    return c.json({ ok: true });
  });
