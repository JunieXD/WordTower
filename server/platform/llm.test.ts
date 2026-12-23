import { afterEach, expect, test, vi } from "vitest";
import { z } from "zod";
import { chat, LlmError } from "./llm.ts";

const reply = (content: string) =>
  Response.json({
    choices: [{ finish_reason: "stop", message: { content } }],
    usage: { prompt_tokens: 100, completion_tokens: 10 },
  });
const ask = () =>
  chat({ system: "", user: "", schema: z.object({ n: z.number() }), maxTokens: 10 });
const fetched = vi.spyOn(globalThis, "fetch");
afterEach(() => {
  fetched.mockReset();
});

test("one request at a time, whoever asks", async () => {
  let running = 0;
  let most = 0;
  fetched.mockImplementation(async () => {
    most = Math.max(most, ++running);
    await new Promise((resolve) => {
      setTimeout(resolve, 5);
    });
    running--;
    return reply('{"n":1}');
  });
  await Promise.all([ask(), ask(), ask()]);
  expect(most).toBe(1);
  expect(fetched).toHaveBeenCalledTimes(3);
  // Only ever this model.
  const body = fetched.mock.calls[0]?.[1]?.body;
  expect(typeof body === "string" ? JSON.parse(body) : null).toMatchObject({ model: "ecnu-plus" });
});

test("whoever comes when too many wait is told at once", async () => {
  fetched.mockImplementation(async () => {
    await new Promise((resolve) => {
      setTimeout(resolve, 20);
    });
    return reply('{"n":1}');
  });
  const all = await Promise.allSettled(Array.from({ length: 9 }, ask));
  const refused = all.filter((one) => one.status === "rejected");
  expect(refused.length).toBeGreaterThan(0);
  expect(refused.every(({ reason }) => reason instanceof LlmError && reason.busy)).toBe(true);
});

test("a busy model is asked once more, one that answers nonsense isn't", async () => {
  fetched.mockResolvedValueOnce(new Response("", { status: 429 }));
  fetched.mockResolvedValueOnce(reply('{"n":2}'));
  expect((await ask()).value).toEqual({ n: 2 });
  fetched.mockClear();
  fetched.mockResolvedValue(reply("not json"));
  const useless = await ask().catch((error: unknown) => error);
  expect(useless).toMatchObject({ message: "模型的回答不是 JSON", busy: false });
  // Which is paid for like any other.
  expect(useless instanceof LlmError && useless.credits).toBeGreaterThan(0);
  expect(fetched).toHaveBeenCalledTimes(1);
  fetched.mockResolvedValue(Response.json({ detail: "maintenance" }));
  await expect(ask()).rejects.toBeInstanceOf(LlmError);
});
