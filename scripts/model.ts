import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";

// The school's model, the only one used. The account may have five requests to it at a time and
// other programs take four, so whoever uses this waits for one answer before the next question.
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

// What this has cost so far, in the school's credits.
export const spent = { credits: 0 };

export class ModelError extends Error {
  // Over the limits or down for a moment, as opposed to an answer of no use.
  readonly busy: boolean;
  constructor(message: string, busy: boolean, cause?: unknown) {
    super(message, { cause });
    this.busy = busy;
  }
}

async function post(body: object, timeoutMs: number): Promise<unknown> {
  const key = z.string({ error: "ECNU_API_KEY is missing" }).min(1).parse(process.env.ECNU_API_KEY);
  let response: Response;
  try {
    response = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (response.ok) return await response.json();
  } catch (error) {
    throw new ModelError("模型没有响应", true, error);
  }
  const busy = response.status === 429 || response.status >= 500;
  throw new ModelError(
    `模型返回 ${response.status}：${(await response.text()).slice(0, 200)}`,
    busy,
  );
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

// Has the model write JSON that fits `schema`, waiting for as long as it is busy, longer each time.
// An answer of no use throws.
export async function ask<T extends z.ZodType>(options: {
  system: string;
  user: string;
  schema: T;
  maxTokens: number;
  temperature?: number;
  timeoutMs?: number;
}): Promise<z.infer<T>> {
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
  let wait = 2_000;
  async function patiently(): Promise<unknown> {
    try {
      return await post(body, options.timeoutMs ?? 10_000);
    } catch (error) {
      if (!(error instanceof ModelError && error.busy)) throw error;
    }
    await sleep(wait);
    wait = Math.min(wait * 2, 120_000);
    return patiently();
  }
  const completion = Completion.safeParse(await patiently());
  if (!completion.success) throw new ModelError("模型的回应看不懂", false, completion.error);
  const { choices, usage } = completion.data;
  const cached = usage.prompt_tokens_details?.cached_tokens ?? 0;
  spent.credits +=
    (dearer(new Date()) *
      ((usage.prompt_tokens - cached) * PRICE.input +
        cached * PRICE.cached +
        usage.completion_tokens * PRICE.output)) /
    1e6;
  const [choice] = choices;
  if (choice?.finish_reason !== "stop") throw new ModelError("模型的回答没有写完", false);
  let value: unknown;
  try {
    value = JSON.parse(choice.message.content);
  } catch (error) {
    throw new ModelError("模型的回答不是 JSON", false, error);
  }
  const parsed = options.schema.safeParse(value);
  if (!parsed.success) throw new ModelError(`模型的回答缺内容：${parsed.error.message}`, false);
  return parsed.data;
}
