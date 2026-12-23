import { sql } from "kysely";
import { afterEach, beforeAll, beforeEach, expect, test, vi } from "vitest";
import type { AskedQuestion } from "../../../shared/run.ts";
import type { Answer } from "../../../shared/schemas.ts";
import { ok, refusal, visitor } from "../../../test/client.ts";
import { addLibrary, addQuestion, player, wordsOf } from "../../../test/fixtures.ts";
import { db } from "../../platform/db.ts";
import { LlmError } from "../../platform/llm.ts";

// What the model makes of a translation, and says about it.
const model = { marks: { meaning: 1, grammar: 1, word: 1 }, away: false };
vi.mock("../../platform/llm.ts", async (load) => ({
  ...(await load<object>()),
  decide: () =>
    model.away ? Promise.reject(new LlmError("模型没有响应", true)) : Promise.resolve(model.marks),
  chat: () => Promise.resolve({ value: { comment: "写得好", better: "Better." }, credits: 1 }),
}));
beforeEach(() => {
  model.marks = { meaning: 1, grammar: 1, word: 1 };
  model.away = false;
});
afterEach(() => {
  vi.useRealTimers();
});

let library = 0;
let words: { id: number; text: string }[] = [];
beforeAll(async () => {
  ({ id: library, words } = await addLibrary("cet4", wordsOf("four", 60)));
  for (const tag of ["zk", "gk", "cet6", "ky"]) await addLibrary(tag, wordsOf(tag, 40));
});

type Api = Awaited<ReturnType<typeof player>>["api"];
const enter = (api: Api, daily = false) => ok(api.runs.$post({ json: { daily } }));
const send = (api: Api, runId: number, no: number, answer: Answer) =>
  api.runs[":id"].answers.$post({ param: { id: String(runId) }, json: { no, answer } });

function solve(question: AskedQuestion | null, right: boolean): Answer {
  switch (question?.type) {
    case "context":
      return { type: "context", choice: `${question.word}${right ? "是" : "甲"}` };
    case "translation":
      return { type: "translation", text: right ? `Here is a ${question.word}.` : "没有" };
    case "cloze":
    case undefined:
      throw new Error("Not a question these tests answer");
  }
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

test("a climb: right answers go up and earn, wrong ones hurt, and it ends at no health", async () => {
  const { api } = await player([library]);
  let run = await enter(api);
  expect(run).toMatchObject({ floor: 1, hp: 100, enemyHp: 10, questionNo: 1, ended: false });
  // Nothing sent along gives the answer away.
  expect(JSON.stringify(run)).not.toContain("因为");

  const up = await ok(send(api, run.id, 1, solve(run.question, true)));
  expect(up).toMatchObject({ no: 1, correct: true, run: { floor: 2, exp: 10, coins: 5 } });
  expect(await ok(api.me.$get())).toMatchObject({
    exp: 10,
    coins: 5,
    bestFloor: 2,
    learned: 1,
    climbing: { floor: 2, hp: 100 },
  });

  ({ run } = up);
  while (!run.ended) {
    const result = await ok(send(api, run.id, run.questionNo, solve(run.question, false)));
    expect(result.correct).toBe(false);
    expect(result.run.hp).toBeLessThan(run.hp);
    ({ run } = result);
  }
  expect(run).toMatchObject({ hp: 0, floor: 2, question: null });
  // Over is over: one more right answer to the last question earns nothing.
  const [last] = await db
    .selectFrom("answers")
    .select("question_id")
    .where("run_id", "=", run.id)
    .orderBy("no", "desc")
    .limit(1)
    .execute();
  await put(run.id, last?.question_id ?? 0);
  const asked = await db
    .selectFrom("question_words as qw")
    .innerJoin("words as w", "w.id", "qw.word_id")
    .select(["qw.type", "w.text"])
    .where("qw.question_id", "=", last?.question_id ?? 0)
    .executeTakeFirstOrThrow();
  const right: Answer =
    asked.type === "context"
      ? { type: "context", choice: `${asked.text}是` }
      : { type: "translation", text: `Here is a ${asked.text}.` };
  expect(await refusal(send(api, run.id, run.questionNo, right))).toBe("409 question_changed");
  expect(await ok(api.me.$get())).toMatchObject({ climbing: null, exp: 10, coins: 5 });
  // Another one starts from the bottom.
  expect(await enter(api)).toMatchObject({ floor: 1, hp: 100, questionNo: 1 });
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
  const answer = solve(run.question, true);
  const first = await ok(send(api, run.id, 1, answer));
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
  expect(await ok(api.me.$get())).toMatchObject({ exp: 10, coins: 5 });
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

test("no climbing without enough words", async () => {
  const none = await player();
  expect(await refusal(none.api.runs.$post({ json: { daily: false } }))).toBe(
    "409 nothing_selected",
  );
  const { id } = await addLibrary("few", wordsOf("few", 9));
  const few = await player([id]);
  expect(await refusal(few.api.runs.$post({ json: { daily: false } }))).toBe("409 too_few_words");
  const { id: unasked } = await addLibrary("bare", wordsOf("bare", 12), false);
  const bare = await player([unasked]);
  expect(await refusal(bare.api.runs.$post({ json: { daily: false } }))).toBe("409 no_questions");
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

test("a cloze is remembered word by word", async () => {
  const own = await addLibrary("fill", wordsOf("fill", 12));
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
  expect(result).toMatchObject({ correct: false, solution: { type: "cloze", text } });
  const lapses = await db
    .selectFrom("user_words")
    .select(["word_id", sql<boolean>`due_at < now() + interval '5 minutes'`.as("soon")])
    .where("user_id", "=", id)
    .orderBy("word_id")
    .execute();
  expect(lapses.map((row) => row.soon)).toEqual([false, true, true, false]);
});

test("a translation is marked by the model, and commented on once asked", async () => {
  const { api } = await player([library]);
  const run = await enter(api);
  const [word] = words;
  await put(run.id, await questionOf("translation", word?.id ?? 0));
  const text = `Here is a ${word?.text ?? ""}.`;

  model.away = true;
  expect(await refusal(send(api, run.id, 1, { type: "translation", text }))).toBe("503 judge_away");
  model.away = false;
  model.marks = { meaning: 0.8, grammar: 0.75, word: 1 };
  const result = await ok(send(api, run.id, 1, { type: "translation", text }));
  expect(result).toMatchObject({ correct: true, given: { score: 81, text } });

  const param = { id: String(run.id) };
  const said = { comment: "写得好", better: "Better." };
  expect(await ok(api.runs[":id"].comment.$post({ param, json: { no: 1 } }))).toEqual(said);
  const { answers } = await ok(api.runs[":id"].$get({ param }));
  expect(answers[0]?.given).toMatchObject(said);
});

test.each([
  ["Here is something.", "没有用上目标单词"],
  ["这里有一个。", "答案里有中文"],
  ["Word", "写一个完整的英文句子"],
])("%j is wrong without asking the model", async (text, fault) => {
  const { api } = await player([library]);
  const run = await enter(api);
  await put(run.id, await questionOf("translation", words[0]?.id ?? 0));
  model.away = true;
  const { given, correct } = await ok(send(api, run.id, 1, { type: "translation", text }));
  expect(correct).toBe(false);
  if (given.type !== "translation") throw new Error("Not a translation");
  expect(given.score).toBe(0);
  expect(given.fault).toContain(fault);
});

test("words that are due come before new ones, and none twice in a row", async () => {
  const { api, id } = await player([library]);
  const due = words.slice(20, 30);
  let run = await enter(api);
  await db
    .insertInto("user_words")
    .values(
      due.map((word) => ({
        user_id: id,
        word_id: word.id,
        due_at: new Date("2026-01-01"),
        last_review_at: new Date("2025-12-01"),
        stability: 5,
        stability_fast: 5,
        difficulty: 5,
        state: 2,
        schedule_status: "review" as const,
        learning_step: 0,
        scheduled_days: 5,
        reps: 3,
        lapses: 0,
      })),
    )
    .execute();
  const asked: string[] = [];
  for (let i = 0; i < 12; i++) {
    ({ run } = await ok(send(api, run.id, run.questionNo, solve(run.question, true))));
    if (run.question && run.question.type !== "cloze") asked.push(run.question.word);
  }
  for (const [i, word] of asked.entries()) expect(asked.slice(i + 1, i + 4)).not.toContain(word);
  const reviewed = asked.filter((word) => due.some((d) => d.text === word));
  expect(reviewed.length).toBeGreaterThanOrEqual(6);
});

test("the daily challenge asks everyone the same, once a day, and ranks them", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2030-05-05T12:00:00+08:00") });
  const [ann, bob] = [await player([library]), await player()];
  // Bought strength counts for nothing here.
  await db.updateTable("users").set({ attack: 90, max_hp: 500 }).where("id", "=", ann.id).execute();
  const right = 7;
  async function climb({ api }: { api: Api }, wins: number) {
    let run = await enter(api, true);
    const asked = [];
    while (!run.ended) {
      asked.push(run.question?.id);
      const answer = solve(run.question, asked.length <= wins);
      ({ run } = await ok(send(api, run.id, run.questionNo, answer)));
    }
    return { asked, run };
  }
  const first = await climb(ann, right);
  expect(first.run).toMatchObject({ day: "2030-05-05", maxHp: 100, attack: 10, floor: 3, exp: 0 });
  const second = await climb(bob, right);
  expect(second.asked).toEqual(first.asked);
  expect(new Set(first.asked).size).toBe(first.asked.length);
  expect(await refusal(ann.api.runs.$post({ json: { daily: true } }))).toBe("409 day_done");

  const { day, ranking, mine } = await ok(bob.api.daily.$get());
  expect(day).toBe("2030-05-05");
  expect(ranking.map(({ rank, name, floor }) => ({ rank, name, floor }))).toEqual([
    { rank: 1, name: ann.username, floor: 3 },
    { rank: 2, name: bob.username, floor: 3 },
  ]);
  expect(mine).toMatchObject({ rank: 2, ended: true, mine: true });

  vi.setSystemTime(new Date("2030-05-06T06:00:00+08:00"));
  expect(await ok(visitor().daily.$get())).toEqual({ day: "2030-05-06", ranking: [], mine: null });
  expect(await enter(ann.api, true)).toMatchObject({ day: "2030-05-06", floor: 1 });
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
  const answered = made.map((run) => ({
    run_id: run.id,
    no: 1,
    user_id: id,
    question_id,
    floor: 1,
    correct: true,
    given: JSON.stringify({ type: "context", choice: "是" }),
    events: "[]",
  }));
  await db.insertInto("answers").values(answered).execute();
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

test("upgrades cost coins, and more health is there at once", async () => {
  const { api, id } = await player([library]);
  const buy = (stat: "hp" | "attack" | "crit") => api.me.upgrade.$post({ json: { stat } });
  expect(await refusal(buy("attack"))).toBe("409 cannot_afford");
  await db.updateTable("users").set({ coins: 250, crit: 99 }).where("id", "=", id).execute();
  const run = await enter(api);
  expect(await ok(buy("hp"))).toMatchObject({ maxHp: 101, coins: 150 });
  expect(await enter(api)).toMatchObject({ id: run.id, hp: 101, maxHp: 101 });
  expect(await ok(buy("crit"))).toMatchObject({ crit: 100, coins: 50 });
  await db.updateTable("users").set({ coins: 500 }).where("id", "=", id).execute();
  expect(await refusal(buy("crit"))).toBe("409 cannot_afford");
  const all = await Promise.allSettled(Array.from({ length: 8 }, () => ok(buy("attack"))));
  expect(all.filter((one) => one.status === "fulfilled")).toHaveLength(5);
  expect(await ok(api.me.$get())).toMatchObject({ attack: 15, coins: 0 });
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
