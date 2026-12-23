import { beforeEach, expect, test, vi } from "vitest";
import { addLibrary, wordsOf } from "../../../test/fixtures.ts";
import { db } from "../../platform/db.ts";
import { LlmError } from "../../platform/llm.ts";
import { fillQuestions } from "./fill.ts";

const asked: string[][] = [];
let busy = false;
vi.mock("../../platform/llm.ts", async (load) => ({
  ...(await load<object>()),
  decide: (_: object, questions: object) =>
    Promise.resolve(
      Object.fromEntries(
        Object.keys(questions).map((key) => [key, key === "solve" ? { a: 1 } : 1]),
      ),
    ),
  chat: ({ user }: { user: string }) => {
    const words = [...user.matchAll(/^\d+\. ([a-z]+)/gm)].map(([, word = ""]) => word);
    asked.push(words);
    if (busy) return Promise.reject(new LlmError("忙", true));
    const items = words.map((word) => ({
      word,
      story: `One day ${word} came to the ${"small town and ".repeat(12)} left again.`,
      meaning: "是",
      distractors: ["甲", "乙", "丙"],
      why: "因为",
      zh: "这里有一个这样的东西。",
      en: `Here is one ${word} for you.`,
    }));
    return Promise.resolve({ value: { items }, credits: 1 });
  },
}));
beforeEach(() => {
  asked.length = 0;
  busy = false;
});

const left = async () =>
  (
    await db
      .selectFrom("words as w")
      .select("w.text")
      .where((eb) =>
        eb.not(
          eb.exists(
            eb
              .selectFrom("question_words as q")
              .select("q.word_id")
              .whereRef("q.word_id", "=", "w.id"),
          ),
        ),
      )
      .execute()
  ).length;

test("words without questions get them, a few at a time, until there are none", async () => {
  await addLibrary("new", wordsOf("new", 9), false);
  await addLibrary("old", wordsOf("old", 3));
  while (await fillQuestions());
  expect(await left()).toBe(0);
  expect(asked.flat().sort()).toEqual(wordsOf("new", 9));
});

test("when the model is busy they stay for later", async () => {
  await addLibrary("late", wordsOf("late", 2), false);
  busy = true;
  expect(await fillQuestions()).toBe(false);
  busy = false;
  while (await fillQuestions());
  expect(await left()).toBe(0);
});

test("a word whose question was taken out of use gets another", async () => {
  const { words } = await addLibrary("bad", wordsOf("bad", 1));
  await db
    .updateTable("question_words")
    .set({ retired: true })
    .where("word_id", "=", words[0]?.id ?? 0)
    .where("type", "=", "context")
    .execute();
  while (await fillQuestions());
  expect(asked.flat()).toEqual(wordsOf("bad", 1));
});
