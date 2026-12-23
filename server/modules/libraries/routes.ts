import { Hono } from "hono";
import { z } from "zod";
import { body, type Env, Id, idParam, signedIn } from "../../platform/http.ts";
import * as libraries from "./service.ts";

const Name = z.string().trim().min(1, "给词库起个名字").max(30, "名字最多 30 个字");

export const libraryRoutes = new Hono<Env>()
  .get("/", signedIn, async (c) => c.json(await libraries.listLibraries(c.var.viewer.id)))
  .put("/selected", signedIn, body(z.object({ ids: z.array(Id).max(60) })), async (c) =>
    c.json(await libraries.selectLibraries(c.var.viewer.id, c.req.valid("json").ids)),
  )
  .post("/", signedIn, body(z.object({ name: Name })), async (c) =>
    c.json(await libraries.createLibrary(c.var.viewer.id, c.req.valid("json").name), 201),
  )
  .get("/:id", signedIn, idParam, async (c) =>
    c.json(await libraries.ownLibrary(c.var.viewer.id, c.req.valid("param").id)),
  )
  .put(
    "/:id",
    signedIn,
    idParam,
    body(
      z.object({
        name: Name,
        description: z.string().trim().max(200, "描述最多 200 个字"),
        wordIds: z.array(Id).max(8000, "一个词库最多 8000 个词"),
      }),
    ),
    async (c) => {
      await libraries.updateLibrary(c.var.viewer.id, c.req.valid("param").id, c.req.valid("json"));
      return c.json({ ok: true });
    },
  )
  .delete("/:id", signedIn, idParam, async (c) => {
    await libraries.removeLibrary(c.var.viewer.id, c.req.valid("param").id);
    return c.json({ ok: true });
  });
