import { expect, test } from "vitest";
import { formsOf, markWord, tokens, worthAsking } from "./words.ts";

test("a word is found in all its forms", () => {
  const find = { text: "find", forms: ["found"] };
  expect(markWord("She found it. He finds them.", find)).toBe(
    "She [[found]] it. He [[finds]] them.",
  );
  expect(markWord("The dog's tail", { text: "dog", forms: [] })).toBe("The [[dog]]'s tail");
  expect(markWord("Nothing here", find)).toBeNull();
});

test("marks the writer put in the wrong place are put right", () => {
  expect(markWord("[[The old]] map was found", { text: "map", forms: [] })).toBe(
    "The old [[map]] was found",
  );
});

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

test("words like 'the' are not asked about", () => {
  expect(worthAsking("art. 这\nadv. 更", 1)).toBe(true);
  expect(worthAsking("art. 那", 1)).toBe(false);
  expect(worthAsking("prep. 在……上", 20)).toBe(false);
  expect(worthAsking("n. 桌子", 500)).toBe(true);
});
