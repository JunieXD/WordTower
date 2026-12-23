import { setTimeout as sleep } from "node:timers/promises";
import type { z } from "zod";
import { chat, LlmError } from "../server/platform/llm.ts";

// What this has cost so far, in the school's credits.
export const spent = { credits: 0 };

// Asks the model, waiting for as long as it is busy, longer each time. An answer of no use throws.
export async function ask<T extends z.ZodType>(
  options: Parameters<typeof chat<T>>[0],
): Promise<z.infer<T>> {
  for (let wait = 2_000; ; wait = Math.min(wait * 2, 120_000)) {
    try {
      const { value, credits } = await chat(options);
      spent.credits += credits;
      return value;
    } catch (error) {
      if (!(error instanceof LlmError)) throw error;
      spent.credits += error.credits;
      if (!error.busy) throw error;
    }
    await sleep(wait);
  }
}
