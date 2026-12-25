import { sql } from "kysely";
import { beforeAll, expect, test } from "vitest";
import { ok, refusal } from "../../../test/client.ts";
import { addLibrary, addQuestion, player, wordsOf } from "../../../test/fixtures.ts";
import { enter, put, questionOf, send, stage } from "../../../test/play.ts";
import { db } from "../../platform/db.ts";

let library = 0;
let words: { id: number; text: string }[] = [];
beforeAll(async () => {
  ({ id: library, words } = await addLibrary("cet4", wordsOf("four", 80)));
});

test("a cloze is remembered word by word", async () => {
  const own = await addLibrary("fill", wordsOf("fill", 12));
  // Too rare for a place by frequency, so the daily challenge has none of them.
  await db.updateTable("words").set({ rank: null }).where("text", "like", "fill%").execute();
  const { api, id } = await player([own.id]);
  const [a, b, c, d] = own.words;
  if (!a || !b || !c || !d) throw new Error("Too few words");
  const four = [a, b, c, d];
  const text = four.map((word) => `Then [[${word.text}]] came.`).join(" ");
  const cloze = await addQuestion(
    "cloze",
    four.map((word) => word.id),
    { text, zh: "来了四个。" },
  );
  const run = await enter(api);
  await put(run.id, cloze);
  const { question } = await enter(api);
  if (question?.type !== "cloze") throw new Error("Not a cloze");
  expect(question.text).toBe("Then [[1]] came. Then [[2]] came. Then [[3]] came. Then [[4]] came.");
  expect([...question.options].sort()).toEqual(four.map((word) => word.text).sort());
  const result = await ok(
    send(api, run.id, 1, { type: "cloze", words: [a.text, c.text, b.text, d.text] }),
  );
  expect(result).toMatchObject({
    correct: false,
    solution: {
      type: "cloze",
      text,
      words: four.map((word) => ({ text: word.text, meaning: `n. ${word.text}` })),
    },
  });
  const lapses = await db
    .selectFrom("user_words")
    .select(["word_id", sql<boolean>`due_at < now() + interval '5 minutes'`.as("soon")])
    .where("user_id", "=", id)
    .orderBy("word_id")
    .execute();
  expect(lapses.map((row) => row.soon)).toEqual([false, true, true, false]);
});

// How soon a word comes back, in days.
const daysTo = async (userId: number, wordId: number) => {
  const { due_at } = await db
    .selectFrom("user_words")
    .select("due_at")
    .where("user_id", "=", userId)
    .where("word_id", "=", wordId)
    .executeTakeFirstOrThrow();
  return (due_at.getTime() - Date.now()) / 86_400_000;
};

test("a sentence comes in pieces, with some that don't belong, and has to be put in order", async () => {
  const { id: wordId = 0, text = "" } = words[0] ?? {};
  const question = await questionOf("translation", wordId);
  const right = `Here is a ${text}.`;
  const days = [];
  for (const sentence of [right, `is a ${text}. Here`, "Here is a wrong."]) {
    const { api, id } = await player([library]);
    const run = await enter(api);
    await put(run.id, question);
    const asked = (await enter(api)).question;
    if (asked?.type !== "translation") throw new Error("Not a translation");
    expect(asked.zh).toBe(`这里有一个${text}。`);
    expect(asked.chunks).toHaveLength(6);
    expect(asked.chunks).toEqual(expect.arrayContaining(["Here", "is a", `${text}.`]));
    // As the right one stands there, with its full stop.
    expect(asked.chunks.filter((chunk) => /^four\w+\.$/.test(chunk))).toHaveLength(4);
    const reply = await ok(send(api, run.id, 1, { type: "translation", text: sentence }));
    expect(reply).toMatchObject({
      correct: sentence === right,
      given: { type: "translation", text: sentence },
      solution: { type: "translation", word: { text }, en: `Here is a [[${text}]].` },
    });
    days.push(await daysTo(id, wordId));
  }
  const [known = 0, disorder = 0, wrong = 0] = days;
  expect(disorder).toBeLessThan(known);
  expect(wrong).toBeLessThan(disorder);
});

test("a word to spell comes with its letters, each once and mixed, and takes no other", async () => {
  const days = [];
  // Right, with a slip, and something else.
  for (const [i, change] of [(w: string) => w.toUpperCase(), (w: string) => `x${w}`].entries()) {
    const { api, id } = await player([library]);
    const run = await enter(api);
    const { id: wordId = 0, text = "" } = words[20 + i] ?? {};
    await put(run.id, await questionOf("translation", wordId), true);
    const { question } = await enter(api);
    if (question?.type !== "spelling") throw new Error("Not a word to spell");
    const { letters, ...others } = question;
    expect(others).toEqual({
      id: question.id,
      type: "spelling",
      zh: `这里有一个${text}。`,
      text: "Here is a [[1]].",
      length: text.length,
    });
    expect([...letters].sort()).toEqual([...new Set(text)].sort());
    expect(letters).not.toEqual([...new Set(text)]);
    const reply = await ok(send(api, run.id, 1, { type: "spelling", text: change(text) }));
    expect(reply).toMatchObject({
      correct: i === 0,
      solution: { type: "translation", word: { text } },
    });
    days.push(await daysTo(id, wordId));
    const [last] = (await ok(api.runs[":id"].$get({ param: { id: String(run.id) } }))).answers;
    expect(last?.given).toEqual({ type: "spelling", text: change(text) });
  }
  expect(days[0]).toBeGreaterThan(1);
  expect(days[1]).toBeLessThan(days[0] ?? 0);
});

test("a question to translate isn't answered with a word, nor one to spell with a sentence", async () => {
  const { api } = await player([library]);
  const run = await enter(api);
  const question = await questionOf("translation", words[22]?.id ?? 0);
  await put(run.id, question);
  expect(await refusal(send(api, run.id, 1, { type: "spelling", text: "word" }))).toBe(
    "400 invalid_request",
  );
  await put(run.id, question, true);
  expect(await refusal(send(api, run.id, 1, { type: "translation", text: "A word." }))).toBe(
    "400 invalid_request",
  );
});

test("a word that was right with a hint comes back sooner than one that was known", async () => {
  const days = [];
  for (const hinted of [false, true]) {
    const { api, id } = await player([library]);
    const run = await enter(api);
    const { id: wordId = 0, text = "" } = words[23] ?? {};
    await put(run.id, await questionOf("translation", wordId), true);
    await stage(run.id, { hero: "mage", skill: hinted });
    const { hint } = await enter(api);
    expect(hint).toEqual(hinted ? { type: "spelling", start: "four" } : null);
    await ok(send(api, run.id, 1, { type: "spelling", text }));
    days.push(await daysTo(id, wordId));
  }
  expect(days[1]).toBeLessThan(days[0] ?? 0);
});

test("the hint for a sentence takes away two that don't belong", async () => {
  const { api } = await player([library]);
  const run = await enter(api);
  const { id = 0, text = "" } = words[24] ?? {};
  await put(run.id, await questionOf("translation", id));
  await stage(run.id, { hero: "mage", skill: true });
  const { hint, question } = await enter(api);
  if (hint?.type !== "translation" || question?.type !== "translation") throw new Error("No hint");
  expect(hint.out).toHaveLength(2);
  expect(question.chunks).toEqual(expect.arrayContaining(hint.out));
  expect(hint.out).not.toContain(`${text}.`);
});
