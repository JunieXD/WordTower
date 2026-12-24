import { expect, test } from "vitest";
import { formsOf, tokens } from "./words.ts";

const has = (text: string, form: string) => formsOf({ text, forms: [] }).has(form);
test("regular forms, whatever the ending", () => {
  expect(has("carry", "carried")).toBe(true);
  expect(has("stop", "stopping")).toBe(true);
  expect(has("make", "making")).toBe(true);
  expect(has("play", "plaies")).toBe(false);
});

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
