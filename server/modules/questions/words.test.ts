import { expect, test } from "vitest";
import { tokens } from "./words.ts";

test("words of a text", () => {
  expect(tokens("It's a well-known fact, isn’t it?")).toEqual([
    "it's",
    "a",
    "well-known",
    "fact",
    "isn’t",
    "it",
  ]);
});
