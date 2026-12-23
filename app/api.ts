import { hc, type InferResponseType } from "hono/client";
import type { Api } from "../server/app.ts";

// Everything the pages ask of the server, typed by the server's own routes.
export const api = hc<Api>("/api");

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
    throw new ApiError(0, "offline", "网络不通，检查一下网络再试");
  }
  const body: unknown = await reply.json().catch(() => null);
  if (reply.ok) {
    // By the types of the route that was asked.
    // oxlint-disable-next-line typescript/consistent-type-assertions
    return body as Awaited<ReturnType<R["json"]>>;
  }
  if (isFailure(body)) throw new ApiError(reply.status, body.error.code, body.error.message);
  throw new ApiError(reply.status, "unavailable", "服务器暂时没有响应，稍后再试");
}

export function messageOf(error: unknown) {
  return error instanceof ApiError ? error.message : "出错了，稍后再试";
}

export type Me = NonNullable<InferResponseType<typeof api.me.$get>>;
export type Library = InferResponseType<typeof api.libraries.$get>[number];
export type Word = InferResponseType<typeof api.words.$get>[number];
export type Daily = InferResponseType<typeof api.daily.$get>;
export type RunSummary = InferResponseType<typeof api.runs.$get>["runs"][number];
export type RunDetail = InferResponseType<(typeof api.runs)[":id"]["$get"]>;
