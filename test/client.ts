import { hc } from "hono/client";
import { type Api, app } from "../server/app.ts";

// Someone in a browser of their own, cookies and all.
export function visitor() {
  let cookie = "";
  return hc<Api>("http://localhost/api", {
    fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
      const headers = new Headers(init?.headers);
      headers.set("origin", "http://localhost");
      if (cookie !== "") headers.set("cookie", cookie);
      const response = await app.request(input, { ...init, headers });
      const set = response.headers.get("set-cookie");
      if (set !== null) cookie = set.split(";")[0] ?? "";
      return response;
    },
  });
}

type Reply = { ok: boolean; status: number; json(): Promise<unknown> };

// What a request came back with; fails the test when it was refused.
export async function ok<R extends Reply>(
  request: Promise<R>,
): Promise<Awaited<ReturnType<R["json"]>>> {
  const reply = await request;
  const body: unknown = await reply.json();
  if (!reply.ok) throw new Error(`${reply.status} ${JSON.stringify(body)}`);
  // By the types of the route that was asked.
  // oxlint-disable-next-line typescript/consistent-type-assertions
  return body as Awaited<ReturnType<R["json"]>>;
}

// Why a request was refused: "409 name_taken".
export async function refusal(request: Promise<Reply>) {
  const reply = await request;
  const body = await reply.json();
  if (reply.ok) throw new Error(`Not refused: ${JSON.stringify(body)}`);
  if (typeof body !== "object" || body === null || !("error" in body)) return reply.status;
  const { error } = body;
  return typeof error === "object" && error !== null && "code" in error
    ? `${reply.status} ${String(error.code)}`
    : reply.status;
}
