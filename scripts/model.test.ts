import { afterEach, expect, test, vi } from "vitest";
import { z } from "zod";
import { ask, ModelError, spent } from "./model.ts";

vi.mock("node:timers/promises", () => ({ setTimeout: () => Promise.resolve() }));

const reply = (content: string) =>
  Response.json({
    choices: [{ finish_reason: "stop", message: { content } }],
    usage: { prompt_tokens: 100, completion_tokens: 10 },
  });
const count = () =>
  ask({ system: "", user: "", schema: z.object({ n: z.number() }), maxTokens: 10 });
const fetched = vi.spyOn(globalThis, "fetch");
afterEach(() => {
  fetched.mockReset();
});

test("a busy model is asked again until it answers, and only ever this one", async () => {
  fetched.mockResolvedValueOnce(new Response("", { status: 429 }));
  fetched.mockRejectedValueOnce(new Error("Timeout"));
  fetched.mockResolvedValueOnce(reply('{"n":2}'));
  expect(await count()).toEqual({ n: 2 });
  expect(fetched).toHaveBeenCalledTimes(3);
  const body = fetched.mock.calls[0]?.[1]?.body;
  expect(typeof body === "string" ? JSON.parse(body) : null).toMatchObject({ model: "ecnu-plus" });
});

test("one that answers nonsense isn't, and is paid for like any other", async () => {
  const before = spent.credits;
  fetched.mockResolvedValue(reply("not json"));
  await expect(count()).rejects.toMatchObject({ message: "模型的回答不是 JSON", busy: false });
  expect(fetched).toHaveBeenCalledTimes(1);
  expect(spent.credits).toBeGreaterThan(before);
  fetched.mockResolvedValue(Response.json({ detail: "maintenance" }));
  await expect(count()).rejects.toBeInstanceOf(ModelError);
});
