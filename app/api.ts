import { hc, type InferResponseType } from "hono/client";
import type { Api } from "../server/app.ts";
import { toast } from "./components/toast.tsx";

// The whole reply, or null. A connection may also die in the middle of one, about which Safari says
// nothing, and a network that wants people to sign in first has a page of its own for an answer.
async function attempt(request: Request, tooLong: number) {
  const late = new AbortController();
  const timer = setTimeout(() => late.abort(), tooLong);
  try {
    const reply = await fetch(request.clone(), { signal: late.signal });
    const text = await reply.text();
    if (reply.ok) JSON.parse(text);
    return new Response(text, reply);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// What can be asked again without anything happening twice. An answer has a number, so that one
// which got there isn't counted again (server/modules/runs/service.ts), and so has whatever else is done
// in a run (moves.ts).
const AGAIN = /^(?:GET|PUT) |^POST \/api\/runs(?:\/\d+\/(?:answers|skill|rest))?$/;
const WAITS = [700, 1500, 3000];

// Nothing of ours takes long, but a translation waits its turn with the model.
const isMarked = (init?: RequestInit) =>
  typeof init?.body === "string" && init.body.includes('"type":"translation"');

// Phones lose their network in lifts, and a new version takes the server away for two seconds: says
// so, and tries for a while.
async function patiently(input: RequestInfo | URL, init?: RequestInit) {
  const request = new Request(input, init);
  const path = request.url.slice(location.origin.length);
  const waits = AGAIN.test(`${request.method} ${path}`) ? WAITS : [];
  const tooLong = waits.length > 0 && !isMarked(init) ? 8_000 : 20_000;
  // The first try may have been made already, by app/early.js.
  const early = request.method === "GET" ? window.early?.[path] : undefined;
  delete window.early?.[path];
  let reply = await (early ?? attempt(request, tooLong));
  for (const [tried, wait] of waits.entries()) {
    // These two are the proxy's, when there is no server behind it.
    if (reply && reply.status !== 502 && reply.status !== 504) break;
    if (tried === 0) toast("网络不稳定，正在重试", "wait");
    await new Promise((resolve) => setTimeout(resolve, wait));
    reply = await attempt(request, tooLong);
  }
  if (!reply) throw new TypeError("No reply");
  return reply;
}

// Everything the pages ask of the server, typed by the server's own routes.
export const api = hc<Api>("/api", { fetch: patiently });

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// The one form the server's failures take (server/platform/http.ts); a proxy's have others.
type Failure = { error: { code: string; message: string } };
function isFailure(body: unknown): body is Failure {
  return typeof body === "object" && body !== null && "error" in body;
}

type Reply = { ok: boolean; status: number; json(): Promise<unknown> };

// What a request came back with, or an error whose message can be shown as it is.
export async function ask<R extends Reply>(
  request: Promise<R>,
): Promise<Awaited<ReturnType<R["json"]>>> {
  let reply: R;
  try {
    reply = await request;
  } catch {
    throw new ApiError(0, "offline", "无法连接网络，请检查后重试");
  }
  const body: unknown = await reply.json().catch(() => null);
  if (reply.ok) {
    // By the types of the route that was asked.
    // oxlint-disable-next-line typescript/consistent-type-assertions
    return body as Awaited<ReturnType<R["json"]>>;
  }
  if (isFailure(body)) throw new ApiError(reply.status, body.error.code, body.error.message);
  throw new ApiError(reply.status, "unavailable", "服务器暂时没有响应，请稍后再试");
}

export function messageOf(error: unknown) {
  return error instanceof ApiError ? error.message : "出现错误，请稍后再试";
}

export type Me = NonNullable<InferResponseType<typeof api.me.$get>>;
export type Library = InferResponseType<typeof api.libraries.$get>[number];
export type Word = InferResponseType<typeof api.words.$get>[number];
export type Sense = InferResponseType<typeof api.words.look.$get>[number];
export type MetWords = InferResponseType<typeof api.words.met.$get>;
export type Daily = InferResponseType<typeof api.daily.$get>;
export type RunSummary = InferResponseType<typeof api.runs.$get>["runs"][number];
export type RunDetail = InferResponseType<(typeof api.runs)[":id"]["$get"]>;
export type Answered = RunDetail["answers"][number];
