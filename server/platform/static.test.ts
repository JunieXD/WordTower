import { existsSync } from "node:fs";
import { Hono } from "hono";
import { expect, test } from "vitest";
import { PAGES, servePages } from "./static.ts";

// Against what `pnpm build` left, when it has run.
test.skipIf(!existsSync(PAGES))("the built pages", async () => {
  const app = new Hono().get("*", await servePages());
  const page = await app.request("/history/12", { headers: { "accept-encoding": "gzip, br" } });
  expect(page.status).toBe(200);
  expect(page.headers.get("content-encoding")).toBe("br");
  expect(page.headers.get("cache-control")).toBe("no-cache");
  expect(page.headers.get("content-security-policy")).toContain("frame-ancestors 'none'");
  // The scripts of this very page, and none it already names.
  const links = page.headers.get("link") ?? "";
  expect(links).toMatch(/\/assets\/run-main-[\w-]+\.js>; rel=modulepreload/);
  expect(links).not.toContain("entry.client");

  const [script = ""] = /\/assets\/run-main-[\w-]+\.js/.exec(links) ?? [];
  const asset = await app.request(script);
  expect(asset.headers.get("content-type")).toBe("text/javascript; charset=utf-8");
  expect(asset.headers.get("cache-control")).toContain("immutable");

  const etag = page.headers.get("etag") ?? "";
  const again = await app.request("/home", { headers: { "if-none-match": etag } });
  expect(again.status).toBe(304);
  expect((await app.request("/assets/gone-1234.js")).status).toBe(404);
  expect((await app.request("/")).headers.get("link")).toMatch(/\/assets\/landing-[\w-]+\.js>/);
});
