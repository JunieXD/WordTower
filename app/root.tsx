import { type ReactNode, useEffect } from "react";
import {
  isRouteErrorResponse,
  Links,
  Meta,
  Outlet,
  Scripts,
  ScrollRestoration,
  useNavigation,
} from "react-router";
import { ANALYTICS, PICTURE, SITE, WHAT } from "../shared/site.ts";
import type { Route } from "./+types/root.ts";
import { ApiError, messageOf } from "./api.ts";
import font from "./assets/font/tower.woff2";
import { Toasts } from "./components/toast.tsx";
import { Button, Panel } from "./components/ui.tsx";
import early from "./early.js?raw";
import fit from "./fit.js?raw";
import { keep } from "./kept.ts";
import { report, reportAll } from "./report.ts";
import "./app.css";

export const links: Route.LinksFunction = () => [
  { rel: "icon", href: "/favicon.png", type: "image/png" },
  { rel: "apple-touch-icon", href: "/icon-192.png" },
  { rel: "manifest", href: "/manifest.webmanifest" },
  { rel: "preload", as: "font", type: "font/woff2", href: font, crossOrigin: "anonymous" },
];

export function Layout({ children }: { children: ReactNode }) {
  return (
    // The script in the head gives it a style of its own.
    <html lang="zh-CN" suppressHydrationWarning>
      <head>
        <meta charSet="utf-8" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content"
        />
        <meta name="theme-color" content="#151229" />
        <meta name="description" content={WHAT} />
        <meta property="og:title" content={SITE} />
        <meta property="og:description" content={WHAT} />
        <meta property="og:image" content={PICTURE} />
        <script dangerouslySetInnerHTML={{ __html: `${fit}\n${early}` }} />
        <Meta />
        <Links />
      </head>
      <body>
        {children}
        <Toasts />
        <ScrollRestoration />
        <Scripts />
      </body>
    </html>
  );
}

export const meta: Route.MetaFunction = () => [{ title: SITE }];

// While the page's code and data are on their way.
export function HydrateFallback() {
  return (
    <div className="grid min-h-[calc(100*var(--vh))] place-items-center">
      <Loading />
    </div>
  );
}

function Loading() {
  return (
    <output aria-label="正在打开" className="flex gap-3">
      {[0, 1, 2].map((n) => (
        <i
          key={n}
          className="size-3 animate-[hop_0.9s_steps(6)_infinite] bg-torch"
          style={{ animationDelay: `${n * 0.15}s` }}
        />
      ))}
    </output>
  );
}

// Once going to another page takes long enough to notice.
function Going() {
  const { state } = useNavigation();
  if (state === "idle") return null;
  return (
    <div className="late pointer-events-none fixed inset-x-0 top-4 z-50 flex justify-center">
      <div className="frame bg-board px-4 pt-4 pb-3">
        <Loading />
      </div>
    </div>
  );
}

// The page shows, be it with an error, which ends what app/early.js does. What nobody had a use for
// till now would be old by the time someone has.
function isUp() {
  delete window.early;
  keep("opened-again", null, "sessionStorage");
  const { pressed } = window;
  delete window.pressed;
  pressed?.click();
}

// Most stories have a character that is only in the second font (app.css). It is here before the first
// of them, which would show it in another for a moment.
function fetchFont() {
  document.fonts.load('1em "Tower 2"', "谜").catch(() => undefined);
}

export default function App() {
  useEffect(reportAll, []);
  useEffect(isUp, []);
  useEffect(fetchFont, []);
  useEffect(() => {
    if (location.host !== ANALYTICS.host) return;
    const script = document.createElement("script");
    script.src = ANALYTICS.src;
    script.defer = true;
    script.dataset.websiteId = ANALYTICS.id;
    document.head.append(script);
  }, []);
  return (
    <>
      <Going />
      <Outlet />
    </>
  );
}

function explain(error: unknown) {
  if (isRouteErrorResponse(error) && error.status === 404) {
    return { title: "没有这个页面", text: "地址可能写错了，或者它已经不在了。" };
  }
  if (error instanceof ApiError && error.status === 404) {
    return { title: "没有这个页面", text: error.message };
  }
  if (error instanceof ApiError && error.code === "signed_out") {
    return { title: "登录过期了", text: "重新登录就能接着来，进度都在。", retry: "去登录" };
  }
  return { title: "页面没有打开", text: messageOf(error), retry: "再试一次" };
}

export function ErrorBoundary({ error }: Route.ErrorBoundaryProps) {
  useEffect(isUp, []);
  useEffect(() => {
    if (!isRouteErrorResponse(error)) report(error);
  }, [error]);
  const { title, text, retry } = explain(error);
  return (
    <main className="mx-auto grid min-h-[calc(100*var(--vh))] max-w-md content-center p-6">
      <Panel>
        <h1 className="mb-3 text-xl">{title}</h1>
        <p className="mb-6 text-soft">{text}</p>
        <div className="flex gap-4">
          {/* A new start finds out by itself that someone has to sign in. */}
          {retry !== undefined && <Button onClick={() => location.reload()}>{retry}</Button>}
          <Button look="plain" onClick={() => location.assign("/home")}>
            回主页
          </Button>
        </div>
      </Panel>
    </main>
  );
}
