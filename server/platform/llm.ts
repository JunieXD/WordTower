import { setTimeout } from "node:timers/promises";
import { z } from "zod";
import { env } from "./env.ts";

// The school's model, the only one used. The account may have five requests to it at a time and
// other programs take four, so here there is never more than one.
const ENDPOINT = "https://chat.ecnu.edu.cn/open/api/v1/chat/completions";
const MODEL = "ecnu-plus";

// Credits per million tokens of input, of input it has seen before, and of output.
const PRICE = { input: 80, cached: 8, output: 320 };

// Twice that on working days from 8 to 22 in Shanghai.
function dearer(now: Date) {
  const there = new Date(now.getTime() + 8 * 3_600_000);
  const [day, hour] = [there.getUTCDay(), there.getUTCHours()];
  return day >= 1 && day <= 5 && hour >= 8 && hour < 22 ? 2 : 1;
}

export class LlmError extends Error {
  // Over the limits or down for a moment, as opposed to an answer of no use.
  readonly busy: boolean;
  // What an answer of no use cost all the same.
  readonly credits: number;
  constructor(message: string, busy: boolean, more: { credits?: number; cause?: unknown } = {}) {
    super(message, { cause: more.cause });
    this.busy = busy;
    this.credits = more.credits ?? 0;
  }
}

// One after another. Whoever would have to wait too long hears so instead.
const MOST_WAITING = 5;
const PATIENCE = 15_000;
let line: Promise<unknown> = Promise.resolve();
let waiting = 0;

async function inTurn<T>(work: () => Promise<T>) {
  if (waiting >= MOST_WAITING) throw new LlmError("排队的太多", true);
  waiting++;
  const since = Date.now();
  const turn = line.then(() => {
    waiting--;
    if (Date.now() - since > PATIENCE) throw new LlmError("排队太久", true);
    return work();
  });
  line = turn.catch(() => undefined);
  return turn;
}

async function post(body: object, timeoutMs: number): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${env.ECNU_API_KEY}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (response.ok) return await response.json();
  } catch (error) {
    throw new LlmError("模型没有响应", true, { cause: error });
  }
  const busy = response.status === 429 || response.status >= 500;
  throw new LlmError(`模型返回 ${response.status}：${(await response.text()).slice(0, 200)}`, busy);
}

const Completion = z.object({
  choices: z
    .array(z.object({ finish_reason: z.string(), message: z.object({ content: z.string() }) }))
    .min(1),
  usage: z.object({
    prompt_tokens: z.number(),
    completion_tokens: z.number(),
    prompt_tokens_details: z.object({ cached_tokens: z.number().nullish() }).nullish(),
  }),
});

// Has the model write JSON that fits `schema`. Being busy for a moment, with whatever else uses
// the account, is no reason to give up.
export function chat<T extends z.ZodType>(options: {
  system: string;
  user: string;
  schema: T;
  maxTokens: number;
  temperature?: number;
  timeoutMs?: number;
}): Promise<{ value: z.infer<T>; credits: number }> {
  const body = {
    model: MODEL,
    temperature: options.temperature ?? 0,
    max_tokens: options.maxTokens,
    response_format: { type: "json_object" },
    thinking: { type: "disabled" },
    messages: [
      { role: "system", content: options.system },
      { role: "user", content: options.user },
    ],
  };
  const ask = () => post(body, options.timeoutMs ?? 10_000);
  return inTurn(async () => {
    const raw = await ask().catch(async (error: unknown) => {
      if (!(error instanceof LlmError && error.busy)) throw error;
      await setTimeout(1000);
      return ask();
    });
    const completion = Completion.safeParse(raw);
    if (!completion.success) {
      throw new LlmError("模型的回应看不懂", false, { cause: completion.error });
    }
    const { choices, usage } = completion.data;
    const cached = usage.prompt_tokens_details?.cached_tokens ?? 0;
    const credits =
      (dearer(new Date()) *
        ((usage.prompt_tokens - cached) * PRICE.input +
          cached * PRICE.cached +
          usage.completion_tokens * PRICE.output)) /
      1e6;
    const useless = (why: string, cause?: unknown) => new LlmError(why, false, { credits, cause });
    const [choice] = choices;
    if (choice?.finish_reason !== "stop") throw useless("模型的回答没有写完");
    let value: unknown;
    try {
      value = JSON.parse(choice.message.content);
    } catch (error) {
      throw useless("模型的回答不是 JSON", error);
    }
    const parsed = options.schema.safeParse(value);
    if (!parsed.success) throw useless(`模型的回答缺内容：${parsed.error.message}`);
    return { value: parsed.data, credits };
  });
}
