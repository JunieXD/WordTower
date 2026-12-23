import { expect, test, vi } from "vitest";
import { insist, LlmError } from "./llm.ts";

test("a busy model is asked again, one that answers nonsense isn't", async () => {
  const busy = vi
    .fn<() => Promise<string>>()
    .mockRejectedValueOnce(new LlmError("忙", true))
    .mockResolvedValue("好");
  const nonsense = vi
    .fn<() => Promise<string>>()
    .mockRejectedValue(new LlmError("不是 JSON", false));
  expect(await insist(busy)).toBe("好");
  expect(busy).toHaveBeenCalledTimes(2);
  await expect(insist(nonsense)).rejects.toThrow("不是 JSON");
  expect(nonsense).toHaveBeenCalledTimes(1);
});
