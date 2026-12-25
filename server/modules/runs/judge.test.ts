import { sql } from "kysely";
import { beforeAll, beforeEach, expect, test, vi } from "vitest";
import { dayOf } from "../../../shared/day.ts";
import { DAILY_TRANSLATIONS } from "../../../shared/limits.ts";
import type { Answer } from "../../../shared/schemas.ts";
import { ok, refusal } from "../../../test/client.ts";
import { addLibrary, addQuestion, player, wordsOf } from "../../../test/fixtures.ts";
import { type Api, enter, put, questionOf, send, stage } from "../../../test/play.ts";
import { db } from "../../platform/db.ts";
import { LlmError } from "../../platform/llm.ts";

// What the model makes of a translation.
const good = { comment: "写得好", better: "Better.", meaning: 4, grammar: 4, word: true };
const away = new LlmError("模型没有响应", true);
const model: { marks: object; fails: LlmError | null; done: Promise<void> | null; asked: number } =
  {
    marks: good,
    fails: null,
    done: null,
    asked: 0,
  };
vi.mock("../../platform/llm.ts", async (load) => ({
  ...(await load<object>()),
  chat: async () => {
    model.asked++;
    await model.done;
    if (model.fails) throw model.fails;
    return { value: model.marks, credits: 0.05 };
  },
}));
beforeEach(() => {
  Object.assign(model, { marks: good, fails: null, done: null, asked: 0 });
});
// Has the model think until it is told to answer.
function thinking() {
  const { promise, resolve } = Promise.withResolvers<void>();
  model.done = promise;
  return resolve;
}

let library = 0;
let words: { id: number; text: string }[] = [];
beforeAll(async () => {
  ({ id: library, words } = await addLibrary("cet4", wordsOf("four", 80)));
});

// A run with the translation of this word next, and a sentence that needs marking.
async function translating(api: Api, word: number) {
  const { id = 0, text = "" } = words[word] ?? {};
  const run = await enter(api);
  await put(run.id, await questionOf("translation", id));
  const answer: Answer = { type: "translation", text: `There are ${text} everywhere.` };
  return { run, send: () => send(api, run.id, 1, answer) };
}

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
      words: four.map((word) => ({ text: word.text, meaning: `n. ${word.text}是` })),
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

test("a translation is marked and commented on at once, and the same one not twice", async () => {
  const { api, id } = await player([library]);
  const run = await enter(api);
  const [word] = words;
  const translation = await questionOf("translation", word?.id ?? 0);
  await put(run.id, translation);
  const text = `There is a ${word?.text ?? ""} here.`;
  model.marks = { ...good, meaning: 3, grammar: 2, word: true };
  const result = await ok(send(api, run.id, 1, { type: "translation", text }));
  expect(result).toMatchObject({
    correct: true,
    given: { score: 70, text, comment: "写得好", better: "Better." },
  });
  const used = () =>
    db
      .selectFrom("model_usage")
      .select(["calls", "credits"])
      .where("user_id", "=", id)
      .executeTakeFirst();
  expect(await used()).toEqual({ calls: 1, credits: 0.05 });

  await put(run.id, translation);
  await ok(send(api, run.id, 2, { type: "translation", text: text.toUpperCase() }));
  // Nor is it asked about what is plainly right.
  await put(run.id, translation);
  const perfect = `here is a ${word?.text ?? ""}`;
  expect(await ok(send(api, run.id, 3, { type: "translation", text: perfect }))).toMatchObject({
    correct: true,
    given: { score: 100 },
  });
  expect(model.asked).toBe(1);
  expect(await used()).toMatchObject({ calls: 1 });
});

test("what the model says decides: the word wrong is all wrong", async () => {
  const { api } = await player([library]);
  const run = await enter(api);
  await put(run.id, await questionOf("translation", words[3]?.id ?? 0));
  model.marks = { ...good, word: false };
  const text = `It was ${words[3]?.text ?? ""} there.`;
  expect(await ok(send(api, run.id, 1, { type: "translation", text }))).toMatchObject({
    correct: false,
    given: { score: 59 },
  });
});

test.each([
  ["Here is something.", "没有使用目标单词"],
  ["这里有一个。", "译文中含有中文"],
  ["Word", "写出一个完整的英文句子"],
])("%j is wrong without asking the model", async (text, fault) => {
  const { api } = await player([library]);
  const run = await enter(api);
  await put(run.id, await questionOf("translation", words[0]?.id ?? 0));
  const { given, correct } = await ok(send(api, run.id, 1, { type: "translation", text }));
  expect(correct).toBe(false);
  if (given.type !== "translation") throw new Error("Not a translation");
  expect(given.score).toBe(0);
  expect(given.fault).toContain(fault);
  expect(model.asked).toBe(0);
});

test("a word counts as used as a part of another", async () => {
  const { api } = await player([library]);
  const run = await enter(api);
  await put(run.id, await questionOf("translation", words[12]?.id));
  const text = `They have a half-${words[12]?.text ?? ""} dog.`;
  expect(await ok(send(api, run.id, 1, { type: "translation", text }))).toMatchObject({
    correct: true,
  });
});

test("when the model is away another question takes the place, and nothing is lost", async () => {
  const { api } = await player([library]);
  const run = await enter(api);
  await put(run.id, await questionOf("translation", words[4]?.id ?? 0));
  model.fails = away;
  const text = `It is a ${words[4]?.text ?? ""} again.`;
  expect(await refusal(send(api, run.id, 1, { type: "translation", text }))).toBe(
    "503 question_replaced",
  );
  const after = await enter(api);
  expect(after).toMatchObject({
    id: run.id,
    questionNo: 1,
    hp: 100,
    question: { type: "context" },
  });
});

test("a translation sent several times over is marked once", async () => {
  const { api } = await player([library]);
  const { run, send: hand } = await translating(api, 5);
  const speak = thinking();
  const all = Array.from({ length: 5 }, () => ok(hand()));
  await vi.waitFor(() => expect(model.asked).toBe(1));
  speak();
  const results = await Promise.all(all);
  expect(results.map((result) => result.run.questionNo)).toEqual([2, 2, 2, 2, 2]);
  expect(model.asked).toBe(1);
  expect((await enter(api)).id).toBe(run.id);
});

test("a question kept until the day's marking was used up is replaced", async () => {
  const { api, id } = await player([library]);
  const { send: hand } = await translating(api, 6);
  await db
    .insertInto("model_usage")
    .values({ day: dayOf(new Date()), user_id: id, calls: DAILY_TRANSLATIONS, credits: 1 })
    .execute();
  expect(await refusal(hand())).toBe("503 question_replaced");
  expect(model.asked).toBe(0);
});

test("what the model says counts as used even when it is of no use", async () => {
  const { api, id } = await player([library]);
  const { send: hand } = await translating(api, 7);
  model.fails = new LlmError("模型的回答不是 JSON", false, { credits: 0.02 });
  expect(await refusal(hand())).toBe("503 question_replaced");
  expect(
    await db
      .selectFrom("model_usage")
      .select(["calls", "credits"])
      .where("user_id", "=", id)
      .execute(),
  ).toEqual([{ calls: 1, credits: 0.02 }]);
});

test("a verdict on a question that has been replaced since counts for nothing", async () => {
  const { api } = await player([library]);
  const { run, send: hand } = await translating(api, 8);
  model.marks = { ...good, meaning: 0 };
  const speak = thinking();
  const late = refusal(hand());
  await vi.waitFor(() => expect(model.asked).toBe(1));
  await put(run.id, await questionOf("context", words[9]?.id ?? 0));
  speak();
  expect(await late).toBe("409 question_changed");
  expect(await enter(api)).toMatchObject({ id: run.id, questionNo: 1, hp: 100 });
});

test("health bought while an answer is being marked stays", async () => {
  const { api, id } = await player([library]);
  const { run, send: hand } = await translating(api, 10);
  await db.updateTable("runs").set({ enemy_hp: 1 }).where("id", "=", run.id).execute();
  await db.updateTable("users").set({ coins: 100 }).where("id", "=", id).execute();
  const speak = thinking();
  const result = ok(hand());
  await vi.waitFor(() => expect(model.asked).toBe(1));
  await ok(api.me.upgrade.$post({ json: { stat: "hp" } }));
  speak();
  expect((await result).run).toMatchObject({ floor: 2, hp: 110, maxHp: 110 });
});

test("the word right and the rest wrong is half known, also when it was marked before", async () => {
  model.marks = { ...good, meaning: 0 };
  for (let i = 0; i < 2; i++) {
    const { api, id } = await player([library]);
    const { send: hand } = await translating(api, 11);
    expect(await ok(hand())).toMatchObject({ correct: false });
    const { soon } = await db
      .selectFrom("user_words")
      .select(sql<boolean>`due_at < now() + interval '5 minutes'`.as("soon"))
      .where("user_id", "=", id)
      .executeTakeFirstOrThrow();
    expect(soon).toBe(false);
  }
  expect(model.asked).toBe(1);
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

test("a word to spell shows its first letter and how long it is, and takes no other", async () => {
  const days = [];
  // Right, with a slip, and something else.
  for (const [i, change] of [(w: string) => w.toUpperCase(), (w: string) => `x${w}`].entries()) {
    const { api, id } = await player([library]);
    const run = await enter(api);
    const { id: wordId = 0, text = "" } = words[20 + i] ?? {};
    await put(run.id, await questionOf("translation", wordId), true);
    const { question } = await enter(api);
    expect(question).toEqual({
      id: question?.id,
      type: "spelling",
      zh: `这里有一个${text}。`,
      text: "Here is a [[1]].",
      first: text.charAt(0),
      length: text.length,
    });
    const reply = await ok(send(api, run.id, 1, { type: "spelling", text: change(text) }));
    expect(reply).toMatchObject({
      correct: i === 0,
      solution: { type: "translation", word: text },
    });
    days.push(await daysTo(id, wordId));
    const [last] = (await ok(api.runs[":id"].$get({ param: { id: String(run.id) } }))).answers;
    expect(last?.given).toEqual({ type: "spelling", text: change(text) });
  }
  expect(days[0]).toBeGreaterThan(1);
  expect(days[1]).toBeLessThan(days[0] ?? 0);
  expect(model.asked).toBe(0);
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
    const { id: wordId = 0 } = words[23] ?? {};
    await put(run.id, await questionOf("translation", wordId), true);
    await stage(run.id, { hero: "mage", skill: hinted });
    const { hint } = await enter(api);
    expect(hint).toEqual(hinted ? { type: "spelling", letters: "four" } : null);
    const text = words[23]?.text ?? "";
    await ok(send(api, run.id, 1, { type: "spelling", text }));
    days.push(await daysTo(id, wordId));
  }
  expect(days[1]).toBeLessThan(days[0] ?? 0);
});
