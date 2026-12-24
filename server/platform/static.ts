import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { extname, join, relative, sep } from "node:path";
import type { Handler } from "hono";
import { z } from "zod";
import { ANALYTICS } from "../../shared/site.ts";
import { env } from "./env.ts";

export const PAGES = join(import.meta.dirname, "../../build/client");

const TYPES: Record<string, string> = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".txt": "text/plain; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};

type File = { type: string; etag: string; plain: Buffer; br?: Buffer; gzip?: Buffer };

// The built pages, all in memory: about a megabyte. scripts/compress.ts has put compressed copies
// next to those worth it.
async function readFiles() {
  const files = new Map<string, File>();
  for (const entry of await readdir(PAGES, { recursive: true, withFileTypes: true })) {
    const type = TYPES[extname(entry.name)];
    if (!entry.isFile() || !type) continue;
    const path = join(entry.parentPath, entry.name);
    const plain = await readFile(path);
    const etag = `"${createHash("sha256").update(plain).digest("base64url").slice(0, 16)}"`;
    const file: File = { type, etag, plain };
    if (existsSync(`${path}.br`)) file.br = await readFile(`${path}.br`);
    if (existsSync(`${path}.gz`)) file.gzip = await readFile(`${path}.gz`);
    files.set(`/${relative(PAGES, path).split(sep).join("/")}`, file);
  }
  return files;
}

const Manifest = z.object({
  routes: z.record(
    z.string(),
    z.object({
      parentId: z.string().optional(),
      path: z.string().optional(),
      module: z.string(),
      clientLoaderModule: z.string().optional(),
      imports: z.array(z.string()),
      css: z.array(z.string()),
    }),
  ),
});

// What each page loads that the start of it, the same for all, doesn't name: sent along as a
// header, or the browser would hear of it only from the scripts that come first. From the list of
// routes the build leaves for the browser.
function linksOf(files: Map<string, File>, start: string) {
  const list = [...files].find(([path]) => path.startsWith("/assets/manifest-"))?.[1];
  if (!list) throw new Error("The build has no list of its routes");
  const text = list.plain.toString();
  const json = text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  const { routes } = Manifest.parse(JSON.parse(json));
  // Pages have no others inside them; the one for addresses that lead nowhere is in no hurry.
  const outer = new Set(Object.values(routes).map((route) => route.parentId));
  const pages = Object.entries(routes).filter(([id, { path }]) => !outer.has(id) && path !== "*");
  return pages.map(([, route]) => {
    const chain = [route];
    for (let at = route; at.parentId !== undefined;) {
      const parent = routes[at.parentId];
      if (!parent) break;
      chain.unshift(parent);
      at = parent;
    }
    const path = chain.flatMap((one) => (one.path ? [one.path] : [])).join("/");
    const wanted = chain.flatMap((one) => [
      ...one.css.map((file) => ({ file, how: "rel=preload; as=style" })),
      ...[one.module, one.clientLoaderModule ?? one.module, ...one.imports].map((file) => ({
        file,
        how: "rel=modulepreload",
      })),
    ]);
    const links = wanted
      .filter(({ file }) => !start.includes(file))
      .map(({ file, how }) => `<${file}>; ${how}`);
    return {
      pattern: new RegExp(`^/${path.replace(/:\w+/g, "[^/]+")}$`),
      link: [...new Set(links)].join(", "),
    };
  });
}

// Everything the pages load is from here, but for the visitor count.
function securityPolicy(html: string) {
  const inline = [...html.matchAll(/<script(?![^>]*\ssrc=)[^>]*>([\s\S]*?)<\/script>/g)].map(
    ([, code = ""]) => `'sha256-${createHash("sha256").update(code).digest("base64")}'`,
  );
  const { origin } = new URL(ANALYTICS.src);
  return [
    "default-src 'self'",
    `script-src 'self' ${origin} ${inline.join(" ")}`,
    `connect-src 'self' ${origin}`,
    "img-src 'self' data:",
    "style-src 'self' 'unsafe-inline'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

export async function servePages(): Promise<Handler> {
  const files = await readFiles();
  function page(name: string) {
    const file = files.get(name);
    if (!file) throw new Error(`build/client${name} is missing`);
    files.delete(name);
    return { ...file, policy: securityPolicy(file.plain.toString()) };
  }
  // The title screen as it looks, and what all the others start as, which find out themselves which
  // of them they are.
  const title = page("/index.html");
  const start = page("/__spa-fallback.html");
  const links = linksOf(files, start.plain.toString());
  const https = env.PUBLIC_URL.startsWith("https:");

  return (c) => {
    const path = c.req.path;
    const asset = files.get(path);
    // Anything else that looks like a file is missing.
    if (!asset && extname(path) !== "") return c.text("Not found", 404);
    const shown = path === "/" ? title : start;
    const file = asset ?? shown;

    c.header("Content-Type", file.type);
    c.header("ETag", file.etag);
    c.header("Vary", "Accept-Encoding");
    c.header("X-Content-Type-Options", "nosniff");
    // Files under /assets have a hash in their names and never change.
    c.header(
      "Cache-Control",
      path.startsWith("/assets/") ? "public, max-age=31536000, immutable" : "no-cache",
    );
    if (https) c.header("Strict-Transport-Security", "max-age=31536000");
    if (!asset) {
      c.header("Content-Security-Policy", shown.policy);
      c.header("Referrer-Policy", "strict-origin-when-cross-origin");
      const link = links.find(({ pattern }) => pattern.test(path))?.link;
      if (link) c.header("Link", link);
    }
    if (c.req.header("if-none-match") === file.etag) return c.body(null, 304);

    const accepted = c.req.header("accept-encoding") ?? "";
    if (file.br && /\bbr\b/.test(accepted)) {
      c.header("Content-Encoding", "br");
      return c.body(new Uint8Array(file.br));
    }
    if (file.gzip && /\bgzip\b/.test(accepted)) {
      c.header("Content-Encoding", "gzip");
      return c.body(new Uint8Array(file.gzip));
    }
    return c.body(new Uint8Array(file.plain));
  };
}
