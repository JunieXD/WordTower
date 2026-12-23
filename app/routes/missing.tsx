import { data, redirect } from "react-router";
import type { Route } from "./+types/missing.ts";

// Where pages of the earlier version have gone.
const MOVED: Record<string, string> = {
  "/social": "/ranking",
  "/leaderboard": "/ranking",
  "/combat/checkout": "/home",
};

export function clientLoader({ request }: Route.ClientLoaderArgs) {
  const { pathname } = new URL(request.url);
  const to = pathname.startsWith("/social") ? "/ranking" : MOVED[pathname];
  if (to !== undefined) throw redirect(to);
  throw data(null, { status: 404 });
}

export default function Missing() {
  return null;
}
