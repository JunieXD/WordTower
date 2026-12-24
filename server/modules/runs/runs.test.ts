import { sql } from "kysely";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import { costOf, enemyAt, NO_LUCK } from "../../../shared/battle.ts";
import { dayOf } from "../../../shared/day.ts";
import { DAILY_QUESTIONS, DAILY_TRANSLATIONS, TRIAL } from "../../../shared/limits.ts";
import type { AskedQuestion } from "../../../shared/run.ts";
import type { Answer } from "../../../shared/schemas.ts";
import { ok, refusal, visitor } from "../../../test/client.ts";
import { addLibrary, addQuestion, player, remembered, wordsOf } from "../../../test/fixtures.ts";
import { db } from "../../platform/db.ts";
import { env } from "../../platform/env.ts";
import { LlmError } from "../../platform/llm.ts";
import { nextQuestion } from "../questions/select.ts";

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
afterEach(() => {
  vi.useRealTimers();
});

let library = 0;
let words: { id: number; text: string }[] = [];
beforeAll(async () => {
  ({ id: library, words } = await addLibrary("cet4", wordsOf("four", 80)));
});

type Api = Awaited<ReturnType<typeof player>>["api"];
const enter = (api: Api, daily = false) => ok(api.runs.$post({ json: { daily } }));
const send = (api: Api, runId: number, no: number, answer: Answer, ms?: number) =>
  api.runs[":id"].answers.$post({
    param: { id: String(runId) },
    json: { no, answer, ...(ms !== undefined && { ms }) },
  });

function solve(question: AskedQuestion | null, right: boolean): Answer {
  if (question?.type !== "context") throw new Error("Not a question these tests answer");
  return { type: "context", choice: `${question.word}${right ? "是" : "甲"}` };
}

// Asks this question next in a run.
const put = (runId: number, questionId: number) =>
  db.updateTable("runs").set({ question_id: questionId }).where("id", "=", runId).execute();
const questionOf = async (type: string, wordId: number) =>
  (
    await db
      .selectFrom("question_words")
      .select("question_id")
      .where("type", "=", type)
      .where("word_id", "=", wordId)
      .executeTakeFirstOrThrow()
  ).question_id;

// A run with the translation of this word next, and a sentence that needs marking.
async function translating(api: Api, word: number) {
  const { id = 0, text = "" } = words[word] ?? {};
  const run = await enter(api);
  await put(run.id, await questionOf("translation", id));
  const answer: Answer = { type: "translation", text: `There are ${text} everywhere.` };
  return { run, send: () => send(api, run.id, 1, answer) };
}

// So many answers given before, to come close to a limit.
async function answered(userId: number, count: number, at = new Date()) {
  const question_id = await questionOf("context", words[0]?.id ?? 0);
  const { id } = await db
    .insertInto("runs")
    .values({
      user_id: userId,
      question_id,
      hp: 0,
      enemy_hp: 10,
      enemy_max_hp: 10,
      enemy_attack: 10,
      ended_at: at,
    })
    .returning("id")
    .executeTakeFirstOrThrow();
  const rows = Array.from({ length: count }, (_, i) => ({
    run_id: id,
    no: i + 1,
    user_id: userId,
    question_id,
    floor: 1,
    correct: true,
    given: JSON.stringify({ type: "context", choice: "是" }),
    events: "[]",
    answered_at: at,
  }));
  await db.insertInto("answers").values(rows).execute();
}

test("a climb: right answers go up and earn, wrong ones hurt, and it ends at no health", async () => {
  const { api } = await player([library]);
  let run = await enter(api);
  expect(run).toMatchObject({ floor: 1, hp: 100, questionNo: 1, ended: false, stop: null });
  // Nothing sent along gives the answer away.
  expect(JSON.stringify(run)).not.toContain("因为");

  let answers = 0;
  while (run.floor === 1) {
    const result = await ok(send(api, run.id, run.questionNo, solve(run.question, true)));
    expect(result).toMatchObject({ no: ++answers, correct: true });
    ({ run } = result);
  }
  expect(run).toMatchObject({ floor: 2, exp: 10 * answers, coins: 5 });
  // Each word met with the question it was met in.
  const { words: met } = await ok(api.words.met.$get({ query: {} }));
  const [about] = await ok(api.words.met[":id"].$get({ param: { id: String(met[0]?.id) } }));
  expect(about).toMatchObject({ type: "context", correct: true, words: [{ text: met[0]?.text }] });
  expect(await ok(api.me.$get())).toMatchObject({
    exp: 10 * answers,
    coins: 5,
    bestFloor: 2,
    learned: answers,
    climbing: { floor: 2, hp: 100 },
    left: DAILY_QUESTIONS - answers,
  });

  let question = run.question;
  while (!run.ended) {
    ({ question } = run);
    const result = await ok(send(api, run.id, run.questionNo, solve(question, false)));
    expect(result.correct).toBe(false);
    expect(result.run.hp).toBeLessThan(run.hp);
    ({ run } = result);
  }
  expect(run).toMatchObject({ hp: 0, floor: 2, question: null, record: true });
  // Over is over: one more right answer to the last question earns nothing.
  expect(await refusal(send(api, run.id, run.questionNo, solve(question, true)))).toBe(
    "409 question_changed",
  );
  expect(await ok(api.me.$get())).toMatchObject({ climbing: null, exp: 10 * answers, coins: 5 });
  // Another one starts from the bottom, and is a record only when it gets higher.
  const next = await enter(api);
  expect(next).toMatchObject({ floor: 1, hp: 100, questionNo: 1, record: false });
  for (const [floor, record] of [
    [2, false],
    [3, true],
  ] as const) {
    const { id } = await enter(api);
    await db.updateTable("runs").set({ floor, hp: 1 }).where("id", "=", id).execute();
    const { question: last } = await enter(api);
    expect((await ok(send(api, id, 1, solve(last, false)))).run).toMatchObject({ floor, record });
  }
});

test("coming back goes on with the same question", async () => {
  const { api } = await player([library]);
  const run = await enter(api);
  const again = await enter(api);
  expect(again).toMatchObject({ id: run.id, question: { id: run.question?.id } });
});

test("an answer sent twice counts once", async () => {
  const { api } = await player([library]);
  const run = await enter(api);
  const first = await ok(send(api, run.id, 1, solve(run.question, true)));
  const later = await ok(send(api, run.id, 1, solve(run.question, false)));
  // The order of the next question's options may differ.
  const { question: _, ...expected } = first.run;
  expect(later).toMatchObject({ no: 1, correct: true, events: first.events, run: expected });
  expect(await ok(api.me.$get())).toMatchObject({ exp: 10 });
});

test("and so do two at the same moment", async () => {
  const { api } = await player([library]);
  const run = await enter(api);
  const answer = solve(run.question, true);
  const results = await Promise.all(
    Array.from({ length: 6 }, () => ok(send(api, run.id, 1, answer))),
  );
  expect(results.map((result) => result.run.questionNo)).toEqual([2, 2, 2, 2, 2, 2]);
  expect(await ok(api.me.$get())).toMatchObject({ exp: 10 });
});

test("only one's own runs, only the question that is asked, only an answer of its kind", async () => {
  const [mine, other] = [await player([library]), await player([library])];
  const run = await enter(mine.api);
  const answer = solve(run.question, true);
  expect(await refusal(send(other.api, run.id, 1, answer))).toBe("404 not_found");
  expect(await refusal(send(mine.api, run.id, 2, answer))).toBe("409 question_changed");
  const cloze: Answer = { type: "cloze", words: ["a", "b", "c", "d"] };
  expect(await refusal(send(mine.api, run.id, 1, cloze))).toBe("400 invalid_request");
  const param = { id: String(run.id) };
  expect(await refusal(other.api.runs[":id"].$get({ param }))).toBe("404 not_found");
  expect(await refusal(visitor().runs.$post({ json: { daily: false } }))).toBe("401 signed_out");
});

test("no climbing without enough words there are questions about", async () => {
  const none = await player();
  expect(await refusal(none.api.runs.$post({ json: { daily: false } }))).toBe(
    "409 nothing_selected",
  );
  const { id } = await addLibrary("few", wordsOf("few", 9));
  const { id: unasked } = await addLibrary("bare", wordsOf("bare", 12), false);
  const few = await player([id, unasked]);
  expect(await refusal(few.api.runs.$post({ json: { daily: false } }))).toBe("409 too_few_words");
});

test("a run goes on when its libraries have nothing left to ask", async () => {
  const { id: unasked } = await addLibrary("later", wordsOf("later", 12), false);
  const { api } = await player([library]);
  let run = await enter(api);
  ({ run } = await ok(send(api, run.id, 1, solve(run.question, true))));
  const met = run.question;
  await ok(api.libraries.selected.$put({ json: { ids: [unasked] } }));
  ({ run } = await ok(send(api, run.id, 2, solve(met, true))));
  expect(run).toMatchObject({ questionNo: 3, ended: false });
  // One of the two they have met.
  expect(words.map((word) => word.text)).toContain(
    run.question?.type === "context" ? run.question.word : "",
  );
});

test("the first time a word is right counts for little, unless there was no time to read", async () => {
  const { api, id } = await player([library]);
  let run = await enter(api);
  const soon = async (right: boolean, ms: number) => {
    const word = run.question?.type === "context" ? run.question.word : "";
    ({ run } = await ok(send(api, run.id, run.questionNo, solve(run.question, right), ms)));
    const { days } = await db
      .selectFrom("user_words as uw")
      .innerJoin("words as w", "w.id", "uw.word_id")
      .select(sql<number>`(extract(epoch FROM uw.due_at - now()) / 86400)::float8`.as("days"))
      .where("uw.user_id", "=", id)
      .where("w.text", "=", word)
      .executeTakeFirstOrThrow();
    return days;
  };
  expect(await soon(true, 20_000)).toBeLessThan(1.5);
  expect(await soon(true, 100)).toBeGreaterThan(3);
  expect(await soon(false, 20_000)).toBeLessThan(0.01);
});

test("new words are asked about in stories, those that have stayed also as translations", async () => {
  const { id } = await player([library]);
  const [fresh, old] = [words[1], words[2]];
  if (!fresh || !old) throw new Error("Too few words");
  const types = async (translate: boolean) => {
    const seen = new Set<string>();
    for (let i = 0; i < 60; i++) {
      const next = await nextQuestion(db, id, translate, Math.random);
      const { type, word_id } = await db
        .selectFrom("question_words")
        .select(["type", "word_id"])
        .where("question_id", "=", next ?? 0)
        .executeTakeFirstOrThrow();
      if (type === "translation") expect(word_id).toBe(old.id);
      seen.add(type);
    }
    return [...seen].sort();
  };
  expect(await types(true)).toEqual(["context"]);
  await db
    .insertInto("user_words")
    .values([
      remembered(id, fresh.id, { stability: 1 }),
      remembered(id, old.id, { stability: 9, due_at: new Date(Date.now() - 1000) }),
    ])
    .execute();
  expect(await types(true)).toEqual(["context", "translation"]);
  expect(await types(false)).toEqual(["context"]);
});

test("a word is first asked about in its most common meaning", async () => {
  const { id: meanings, words: many } = await addLibrary("many", wordsOf("many", 12));
  const { id } = await player([meanings]);
  const again = new Set<number>();
  for (const word of many) {
    const content = {
      story: `A [[${word.text}]].`,
      meaning: "别的",
      distractors: ["甲", "乙", "丙"],
    };
    const other = await addQuestion("context", [word.id], { ...content, why: "" });
    await db
      .updateTable("question_words")
      .set({ place: 2 })
      .where("question_id", "=", other)
      .execute();
    again.add(other);
  }
  const next = () => db.transaction().execute((trx) => nextQuestion(trx, id, false, () => 0.5));
  for (let i = 0; i < 20; i++) expect(again.has((await next()) ?? 0)).toBe(false);
});

test("of the words due the one nearest to being forgotten comes first, and none twice in a row", async () => {
  const { api, id } = await player([library]);
  let run = await enter(api);
  const hour = 3_600_000;
  const now = Date.now();
  const due = words.slice(20, 50);
  await db
    .insertInto("user_words")
    .values(
      due.map((word, i) =>
        // Learned a day ago to be asked again an hour later, or a month ago for yesterday.
        i === 7
          ? remembered(id, word.id, {
              last_review_at: new Date(now - 24 * hour),
              due_at: new Date(now - 23 * hour),
              stability: 1,
            })
          : remembered(id, word.id, {
              last_review_at: new Date(now - 30 * 24 * hour),
              due_at: new Date(now - 25 * hour),
              stability: 1,
            }),
      ),
    )
    .execute();
  const asked: string[] = [];
  for (let i = 0; i < 14; i++) {
    ({ run } = await ok(send(api, run.id, run.questionNo, solve(run.question, true))));
    if (run.question?.type !== "context") break;
    asked.push(run.question.word);
  }
  for (const [i, word] of asked.entries()) expect(asked.slice(i + 1, i + 4)).not.toContain(word);
  const reviewed = asked.filter((word) => due.some((d) => d.text === word));
  expect(reviewed[0]).toBe(due[7]?.text);
  // Among so many that wait, hardly a new one.
  expect(reviewed.length).toBeGreaterThan(asked.length / 2);
});

test("new words are about as rare as someone can manage", async () => {
  // From the hundredth word by frequency to the 23000th.
  const { id: wide, words: all } = await addLibrary("wide", wordsOf("wide", 40));
  for (const [i, { id }] of all.entries()) {
    const rank = Math.round(100 * 1.15 ** i);
    await db.updateTable("words").set({ rank }).where("id", "=", id).execute();
  }
  const { id } = await player([wide]);
  const middleRank = async (reach: number) => {
    await db.updateTable("users").set({ reach }).where("id", "=", id).execute();
    const ranks: number[] = [];
    for (let i = 0; i < 31; i++) {
      const next = await nextQuestion(db, id, false, Math.random);
      const word = await db
        .selectFrom("question_words as qw")
        .innerJoin("words as w", "w.id", "qw.word_id")
        .select("w.rank")
        .where("qw.question_id", "=", next ?? 0)
        .executeTakeFirstOrThrow();
      ranks.push(word.rank ?? 0);
    }
    return ranks.sort((a, b) => a - b)[15];
  };
  expect(await middleRank(300)).toBeLessThan(1000);
  expect(await middleRank(9000)).toBeGreaterThan(4000);
});

test("a right answer leads to rarer new words, a wrong one back to common ones", async () => {
  const { api, id } = await player([library]);
  const reach = async () =>
    (await db.selectFrom("users").select("reach").where("id", "=", id).executeTakeFirstOrThrow())
      .reach;
  const start = await reach();
  let run = await enter(api);
  ({ run } = await ok(send(api, run.id, run.questionNo, solve(run.question, true))));
  expect(await reach()).toBeGreaterThan(start);
  await ok(send(api, run.id, run.questionNo, solve(run.question, false)));
  const after = await reach();
  expect(after).toBeLessThan(start);
  // The daily challenge has its own idea of how rare a word should be.
  const daily = await enter(api, true);
  await ok(send(api, daily.id, daily.questionNo, solve(daily.question, true)));
  expect(await reach()).toBe(after);
});

test("four words at once come instead of new ones, so hardly while many wait", async () => {
  const { id: mixed, words: some } = await addLibrary("mixed", wordsOf("mixed", 80));
  // Too rare for a place by frequency, so the daily challenge has none of them.
  await db.updateTable("words").set({ rank: null }).where("text", "like", "mixed%").execute();
  const four = some.slice(60, 64);
  const cloze = await addQuestion(
    "cloze",
    four.map((word) => word.id),
    { text: four.map((word) => `[[${word.text}]]`).join(" "), zh: "" },
  );
  const { id } = await player([mixed]);
  const clozes = async () => {
    let count = 0;
    for (let i = 0; i < 150; i++)
      if ((await nextQuestion(db, id, false, Math.random)) === cloze) count++;
    return count;
  };
  const met = some.slice(0, 60).map((word) => remembered(id, word.id));
  await db.insertInto("user_words").values(met).execute();
  // Of 150 about 17 with none due, about 3 with sixty.
  expect(await clozes()).toBeGreaterThan(4);
  await db
    .updateTable("user_words")
    .set({ due_at: new Date(Date.now() - 1000) })
    .where("user_id", "=", id)
    .execute();
  expect(await clozes()).toBeLessThan(11);
});

test("new words come from all of someone's libraries", async () => {
  const other = await addLibrary("other", wordsOf("other", 20));
  const { id } = await player([library, other.id]);
  const from = new Set<number>();
  for (let i = 0; i < 30; i++) {
    const next = await nextQuestion(db, id, false, Math.random);
    const { library_id } = await db
      .selectFrom("question_words as qw")
      .innerJoin("library_words as lw", "lw.word_id", "qw.word_id")
      .select("lw.library_id")
      .where("qw.question_id", "=", next ?? 0)
      .executeTakeFirstOrThrow();
    from.add(library_id);
  }
  expect(from).toEqual(new Set([library, other.id]));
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
  ["Here is something.", "没有用上目标单词"],
  ["这里有一个。", "答案里有中文"],
  ["Word", "写一个完整的英文句子"],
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

test("guests can try so many questions, and go on where they were with an account", async () => {
  const api = visitor();
  const { id } = await ok(api.auth.guest.$post());
  await ok(api.libraries.selected.$put({ json: { ids: [library] } }));
  expect(await ok(api.me.$get())).toMatchObject({ left: TRIAL });
  await answered(id, TRIAL - 1);
  const run = await enter(api);
  const last = await ok(send(api, run.id, 1, solve(run.question, true)));
  expect(last.run).toMatchObject({ stop: "trial", question: null, ended: false });
  expect(await refusal(send(api, run.id, 2, solve(run.question, true)))).toBe("403 trial_over");
  expect(await enter(api)).toMatchObject({ id: run.id, stop: "trial", question: null });

  await ok(api.auth.claim.$post({ json: { username: "tried-it", password: "secret1" } }));
  const on = await enter(api);
  expect(on).toMatchObject({ id: run.id, questionNo: 2, stop: null });
  await ok(send(api, run.id, 2, solve(on.question, true)));
});

test("what costs more than playing needs an account", async () => {
  const api = visitor();
  await ok(api.auth.guest.$post());
  const refused = "403 account_needed";
  expect(await refusal(api.runs.$post({ json: { daily: true } }))).toBe(refused);
  expect(await refusal(api.libraries.$post({ json: { name: "我的" } }))).toBe(refused);
  expect(await refusal(api.words.$get({ query: { q: "a" } }))).toBe(refused);
  expect(await refusal(api.words.recognize.$post({ json: { words: ["a"] } }))).toBe(refused);
});

test("the days in a row someone has answered something, from six to six", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2030-04-10T05:00:00+08:00") });
  const { api, id } = await player([library]);
  const days = async () => {
    const me = await ok(api.me.$get());
    return { today: me?.today, streak: me?.streak };
  };
  expect(await days()).toEqual({ today: 0, streak: 0 });
  // The 9th by the clock of the site, the 8th, the 7th; and one before a gap.
  await answered(id, 3, new Date("2030-04-10T04:00:00+08:00"));
  await answered(id, 1, new Date("2030-04-08T06:00:00+08:00"));
  await answered(id, 1, new Date("2030-04-08T05:59:00+08:00"));
  await answered(id, 1, new Date("2030-04-05T12:00:00+08:00"));
  expect(await days()).toEqual({ today: 3, streak: 3 });
  // A new day doesn't end it, a day without an answer does.
  vi.setSystemTime(new Date("2030-04-10T06:00:00+08:00"));
  expect(await days()).toEqual({ today: 0, streak: 3 });
  vi.setSystemTime(new Date("2030-04-11T06:00:00+08:00"));
  expect(await days()).toEqual({ today: 0, streak: 0 });
});

test("with an account there is a limit for a day, and the next day more", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2030-03-03T05:00:00+08:00") });
  const { api, id } = await player([library]);
  const run = await enter(api);
  await answered(id, DAILY_QUESTIONS);
  expect(await refusal(send(api, run.id, 1, solve(run.question, true)))).toBe("403 day_full");
  expect(await enter(api)).toMatchObject({ stop: "day", question: null });
  vi.setSystemTime(new Date("2030-03-03T06:00:00+08:00"));
  const on = await enter(api);
  expect(on).toMatchObject({ id: run.id, stop: null });
  await ok(send(api, run.id, 1, solve(on.question, true)));
});

test("translations stop at one's own share, and at everyone's", async () => {
  const { mayTranslate } = await import("../limits/service.ts");
  const { id, username } = await player([library]);
  const other = await player([library]);
  const day = dayOf(new Date());
  expect(await mayTranslate({ id, username })).toBe(true);
  expect(await mayTranslate({ id, username: null })).toBe(false);
  await db.deleteFrom("model_usage").execute();
  await db
    .insertInto("model_usage")
    .values({ day, user_id: id, calls: DAILY_TRANSLATIONS, credits: 1 })
    .execute();
  expect(await mayTranslate({ id, username })).toBe(false);
  expect(await mayTranslate(other)).toBe(true);
  await db.updateTable("model_usage").set({ credits: env.MODEL_CREDITS_A_DAY }).execute();
  expect(await mayTranslate(other)).toBe(false);
  await db.deleteFrom("model_usage").execute();
});

test("the daily challenge asks everyone the same, once a day, and ranks them", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2030-05-05T12:00:00+08:00") });
  const [ann, bob, eve] = [await player([library]), await player(), await player()];
  // Bought strength counts for nothing here.
  await db
    .updateTable("users")
    .set({ hp_level: 50, attack_level: 90, crit_level: 20 })
    .where("id", "=", ann.id)
    .execute();
  async function climb({ api }: { api: Api }, answers: boolean[]) {
    let run = await enter(api, true);
    const asked = [];
    while (!run.ended) {
      asked.push(run.question?.id);
      const answer = solve(run.question, answers[asked.length - 1] ?? false);
      ({ run } = await ok(send(api, run.id, run.questionNo, answer)));
    }
    return { asked, run };
  }
  const right = Array.from({ length: 4 }, () => true);
  const first = await climb(ann, right);
  expect(first.run).toMatchObject({ day: "2030-05-05", maxHp: 100, attack: 10, floor: 3 });
  expect(first.run.enemyMaxHp).toBe(enemyAt(3, NO_LUCK).hp);
  const second = await climb(bob, right);
  expect(second.asked).toEqual(first.asked);
  expect(new Set(first.asked).size).toBe(first.asked.length);
  expect(await refusal(ann.api.runs.$post({ json: { daily: true } }))).toBe("409 day_done");
  // As high, and with one more blow at the enemy there.
  await climb(eve, [...right, true]);

  const { day, ranking, mine } = await ok(bob.api.daily.$get({ query: {} }));
  expect(day).toBe("2030-05-05");
  expect(ranking.map(({ rank, name, floor }) => ({ rank, name, floor }))).toEqual([
    { rank: 1, name: eve.username, floor: 3 },
    { rank: 2, name: ann.username, floor: 3 },
    { rank: 3, name: bob.username, floor: 3 },
  ]);
  expect(mine).toMatchObject({ rank: 3, ended: true, mine: true });

  vi.setSystemTime(new Date("2030-05-06T06:00:00+08:00"));
  // Yesterday's is still there to see.
  expect(await ok(bob.api.daily.$get({ query: { day: "yesterday" } }))).toEqual({
    day,
    ranking,
    mine,
  });
  expect(await ok(visitor().daily.$get({ query: {} }))).toEqual({
    day: "2030-05-06",
    ranking: [],
    mine: null,
  });
  expect(await enter(ann.api, true)).toMatchObject({ day: "2030-05-06", floor: 1 });
});

const stories = () => db.updateTable("question_words").where("type", "=", "context");

test("a story of the day is about a word's most common meaning", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2030-08-01T12:00:00+08:00") });
  // Of all words only one is still asked about so.
  const [only] = words;
  await stories()
    .set({ place: 2 })
    .where("word_id", "!=", only?.id ?? 0)
    .execute();
  const { api } = await player();
  const { question } = await enter(api, true);
  await stories().set({ place: 1 }).execute();
  expect(question).toMatchObject({ type: "context", word: only?.text });
});

test("a challenge still open at six is over", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2030-06-01T12:00:00+08:00") });
  const { api } = await player();
  const run = await enter(api, true);
  vi.setSystemTime(new Date("2030-06-02T06:00:00+08:00"));
  expect(await refusal(send(api, run.id, 1, solve(run.question, true)))).toBe("409 day_over");
});

test("many at once get the same first question of the day", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2030-07-01T12:00:00+08:00") });
  const people = await Promise.all(Array.from({ length: 8 }, () => player()));
  const runs = await Promise.all(people.map(({ api }) => enter(api, true)));
  expect(new Set(runs.map((run) => run.question?.id)).size).toBe(1);
});

test("the history: newest first, page by page", async () => {
  const { api, id } = await player([library]);
  const question_id = await questionOf("context", words[0]?.id ?? 0);
  const rows = Array.from({ length: 25 }, (_, i) => ({
    user_id: id,
    question_id,
    floor: i + 1,
    hp: 0,
    enemy_hp: 10,
    enemy_max_hp: 10,
    enemy_attack: 10,
    ended_at: new Date(),
  }));
  const made = await db.insertInto("runs").values(rows).returning("id").execute();
  const given = made.map((run) => ({
    run_id: run.id,
    no: 1,
    user_id: id,
    question_id,
    floor: 1,
    correct: true,
    given: JSON.stringify({ type: "context", choice: "是" }),
    events: "[]",
  }));
  await db.insertInto("answers").values(given).execute();
  const page = await ok(api.runs.$get({ query: {} }));
  expect(page.more).toBe(true);
  expect(page.runs.map((run) => run.nth)).toEqual(Array.from({ length: 20 }, (_, i) => 25 - i));
  const rest = await ok(api.runs.$get({ query: { before: String(page.runs.at(-1)?.id) } }));
  expect(rest).toMatchObject({ more: false });
  expect(rest.runs.map((run) => run.floor)).toEqual([5, 4, 3, 2, 1]);
  const detail = await ok(api.runs[":id"].$get({ param: { id: String(made[3]?.id) } }));
  expect(detail.run).toMatchObject({ nth: 4, answers: 1, correct: 1, open: false });
  expect(detail.answers[0]).toMatchObject({ type: "context", content: { why: "因为" } });
});

test("a new level brings coins, and says so", async () => {
  const { api, id } = await player([library]);
  await db.updateTable("users").set({ exp: 95 }).where("id", "=", id).execute();
  const run = await enter(api);
  // One that doesn't fall at once, which would bring coins too.
  await db.updateTable("runs").set({ enemy_hp: 100 }).where("id", "=", run.id).execute();
  const { events } = await ok(send(api, run.id, 1, solve(run.question, true)));
  expect(events.at(-1)).toEqual({ type: "level_up", level: 2, coins: 20 });
  expect(await ok(api.me.$get())).toMatchObject({ exp: 105, coins: 20 });
});

test("upgrades cost more each time, and more health is there at once", async () => {
  const { api, id } = await player([library]);
  const buy = (stat: "hp" | "attack" | "crit") => api.me.upgrade.$post({ json: { stat } });
  const own = (set: object) => db.updateTable("users").set(set).where("id", "=", id).execute();
  expect(await refusal(buy("attack"))).toBe("409 cannot_afford");
  await own({ coins: costOf(0) + costOf(1) });
  const run = await enter(api);
  expect(await ok(buy("hp"))).toMatchObject({ levels: { hp: 1 }, coins: costOf(1) });
  expect(await enter(api)).toMatchObject({ id: run.id, hp: 110, maxHp: 110 });
  expect(await ok(buy("hp"))).toMatchObject({ levels: { hp: 2 }, coins: 0 });
  await own({ coins: 9999, crit_level: 20 });
  expect(await refusal(buy("crit"))).toBe("409 at_most");
  await own({ coins: costOf(0) + costOf(1) + costOf(2) });
  const all = await Promise.allSettled(Array.from({ length: 8 }, () => ok(buy("attack"))));
  expect(all.filter((one) => one.status === "fulfilled")).toHaveLength(3);
  expect(await ok(api.me.$get())).toMatchObject({ levels: { attack: 3 }, coins: 0 });
});

test("health bought at the moment a climb starts counts for it", async () => {
  const { api, id } = await player([library]);
  const [buying, paid] = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
  const purchase = db.transaction().execute(async (trx) => {
    await trx.updateTable("users").set({ hp_level: 1 }).where("id", "=", id).execute();
    buying.resolve();
    await paid.promise;
  });
  await buying.promise;
  const run = enter(api);
  await new Promise((resolve) => {
    setTimeout(resolve, 100);
  });
  paid.resolve();
  await purchase;
  expect(await run).toMatchObject({ hp: 110, maxHp: 110 });
});

test("buying strength in the middle of an answer never gets either stuck", async () => {
  const { api, id } = await player([library]);
  await db.updateTable("users").set({ coins: 1_000_000 }).where("id", "=", id).execute();
  const buy = () => ok(api.me.upgrade.$post({ json: { stat: "hp" } }));
  let run = await enter(api);
  for (let i = 0; i < 15; i++) {
    const [result] = await Promise.all([
      ok(send(api, run.id, run.questionNo, solve(run.question, true))),
      buy(),
      buy(),
      buy(),
    ]);
    ({ run } = result);
  }
  expect(await enter(api)).toMatchObject({ questionNo: 16, hp: 550, maxHp: 550 });
});

test("a question two people report is asked no more", async () => {
  const { id, words: few } = await addLibrary("odd", wordsOf("odd", 10));
  const reported = await questionOf("context", few[0]?.id ?? 0);
  const param = { id: String(reported) };
  for (let i = 0; i < 2; i++) {
    const { api } = await player([id]);
    expect(await refusal(api.questions[":id"].feedback.$put({ param, json: { rating: 1 } }))).toBe(
      "404 not_found",
    );
    const run = await enter(api);
    await put(run.id, reported);
    const { question } = await enter(api);
    await ok(send(api, run.id, 1, solve(question, true)));
    await ok(api.questions[":id"].feedback.$put({ param, json: { rating: 1 } }));
    await ok(api.questions[":id"].feedback.$put({ param, json: { report: "两个都对" } }));
  }
  const left = await db
    .selectFrom("question_words")
    .select("retired")
    .where("question_id", "=", reported)
    .execute();
  expect(left).toEqual([{ retired: true }]);
  const feedback = await db
    .selectFrom("question_feedback")
    .select(["rating", "report"])
    .where("question_id", "=", reported)
    .execute();
  expect(feedback).toEqual(Array.from({ length: 2 }, () => ({ rating: 1, report: "两个都对" })));
});
