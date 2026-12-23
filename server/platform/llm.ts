import { setTimeout } from "node:timers/promises";
import { z } from "zod";
import { env } from "./env.ts";

// The school's models: chat for writing, `ecnu-decision` for judging. The latter answers questions
// about a text with probabilities instead of words, in about 0.15 seconds.
const BASE = "https://chat.ecnu.edu.cn/open/api/v1";

// Their limits are per account and model and shared with whatever else runs on it, so each kind of
// work here keeps to its own slots and nothing uses all of them.
function slots(size: number) {
  let free = size;
  const waiting: (() => void)[] = [];
  return async function run<T>(work: () => Promise<T>) {
    if (free > 0) free--;
    else await new Promise<void>((resolve) => waiting.push(resolve));
    try {
      return await work();
    } finally {
      const next = waiting.shift();
      if (next) next();
      else free++;
    }
  };
}

const chatSlots = slots(env.CHAT_SLOTS);
const decisionSlots = slots(3);

export class LlmError extends Error {
  // Over the limits or down for a moment, as opposed to an answer of no use.
  readonly busy: boolean;
  constructor(message: string, busy: boolean, cause?: unknown) {
    super(message, { cause });
    this.busy = busy;
  }
}

async function post(path: string, body: object, timeoutMs: number): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(BASE + path, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${env.ECNU_API_KEY}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (response.ok) return await response.json();
  } catch (error) {
    throw new LlmError("模型没有响应", true, error);
  }
  const busy = response.status === 429 || response.status >= 500;
  throw new LlmError(`模型返回 ${response.status}：${(await response.text()).slice(0, 200)}`, busy);
}

// For when someone is waiting: the model being busy for a moment, with whatever else uses the
// account, is no reason to give up.
export async function insist<T>(work: () => Promise<T>) {
  for (const pause of [300, 1000, 2500]) {
    try {
      return await work();
    } catch (error) {
      if (!(error instanceof LlmError && error.busy)) throw error;
      await setTimeout(pause);
    }
  }
  return work();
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

// Credits per million tokens of ecnu-max: input, cached input, output.
const PRICE = { input: 300, cached: 30, output: 1200 };

// Has the model write JSON that fits `schema`.
export function chat<T extends z.ZodType>(options: {
  system: string;
  user: string;
  schema: T;
  maxTokens: number;
  temperature?: number;
  timeoutMs?: number;
}) {
  return chatSlots(async () => {
    const raw = await post(
      "/chat/completions",
      {
        model: "ecnu-max",
        temperature: options.temperature ?? 0.7,
        max_tokens: options.maxTokens,
        response_format: { type: "json_object" },
        thinking: { type: "disabled" },
        messages: [
          { role: "system", content: options.system },
          { role: "user", content: options.user },
        ],
      },
      options.timeoutMs ?? 60_000,
    );
    const { choices, usage } = Completion.parse(raw);
    const [choice] = choices;
    const cached = usage.prompt_tokens_details?.cached_tokens ?? 0;
    const credits =
      ((usage.prompt_tokens - cached) * PRICE.input +
        cached * PRICE.cached +
        usage.completion_tokens * PRICE.output) /
      1e6;
    if (choice?.finish_reason !== "stop") throw new LlmError("模型的回答没有写完", false);
    let value: unknown;
    try {
      value = JSON.parse(choice.message.content);
    } catch (error) {
      throw new LlmError("模型的回答不是 JSON", false, error);
    }
    const parsed = options.schema.safeParse(value);
    if (!parsed.success) throw new LlmError(`模型的回答缺内容：${parsed.error.message}`, false);
    return { value: parsed.data, credits };
  });
}

type Question =
  | { type: "noul"; instructions: string; criteria?: { true: string; false: string } }
  | { type: "choice"; instructions: string; criteria: Record<string, string> }
  | { type: "score"; instructions: string; criteria: string[] };

// How likely something is true.
export function yes(instructions: string, criteria?: { true: string; false: string }) {
  return { type: "noul", instructions, ...(criteria && { criteria }) } as const;
}

// Which of the options, by key.
export function pick(instructions: string, criteria: Record<string, string>) {
  return { type: "choice", instructions, criteria } as const;
}

// How far along the levels, 0 for the first and 1 for the last.
export function grade(instructions: string, criteria: string[]) {
  return { type: "score", instructions, criteria } as const;
}

const Answer = z.union([
  z.object({ noul: z.number() }).transform((a) => a.noul),
  z
    .object({ score: z.number(), probabilities: z.record(z.string(), z.number()) })
    .transform((a) => a.score / Math.max(1, Object.keys(a.probabilities).length - 1)),
  z.object({ probabilities: z.record(z.string(), z.number()) }).transform((a) => a.probabilities),
]);

type AnswerTo<Q extends Question> = Q extends { type: "choice" } ? Record<string, number> : number;

// Judges `state` by each question: a probability, a position on the scale, or one per option.
export function decide<Q extends Record<string, Question>>(state: object, questions: Q) {
  return decisionSlots(async () => {
    const raw = await post("/systemone", { model: "ecnu-decision", state, questions }, 8_000);
    const { answers } = z.object({ answers: z.record(z.string(), Answer) }).parse(raw);
    // The service answers exactly the questions it was asked, each in the form of its type.
    // oxlint-disable-next-line typescript/consistent-type-assertions
    return answers as { [K in keyof Q]: AnswerTo<Q[K]> };
  });
}
