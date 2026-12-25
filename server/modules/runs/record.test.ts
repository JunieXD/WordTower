import { beforeAll, expect, test } from "vitest";
import { ok, refusal } from "../../../test/client.ts";
import { addLibrary, addQuestion, player, wordsOf } from "../../../test/fixtures.ts";
import { type Api, enter, questionOf, send, solve } from "../../../test/play.ts";
import { db } from "../../platform/db.ts";

let library = 0;
let words: { id: number; text: string }[] = [];
beforeAll(async () => {
  ({ id: library, words } = await addLibrary("cet4", wordsOf("four", 60)));
});

const paramOf = (run: { id: number }) => ({ id: String(run.id) });
const end = (api: Api, run: { id: number }) => api.runs[":id"].end.$post({ param: paramOf(run) });

test("a run ends when they want it to, for good, with all they have won in it", async () => {
  const { api } = await player([library]);
  let run = await enter(api);
  ({ run } = await ok(send(api, run.id, run.questionNo, solve(run.question, true))));
  const { question, exp, coins } = run;
  const ended = await ok(end(api, run));
  expect(ended).toMatchObject({ id: run.id, ended: true, question: null, stop: null, exp, coins });
  expect(ended.hp).toBeGreaterThan(0);
  // Once more, as when the response got lost.
  expect(await ok(end(api, run))).toMatchObject({ ended: true });
  expect(await refusal(send(api, run.id, run.questionNo, solve(question, true)))).toBe(
    "409 question_changed",
  );
  expect(await ok(api.me.$get())).toMatchObject({ climbing: null, exp });
  expect((await ok(api.runs.$get({ query: {} }))).runs).toMatchObject([
    { id: run.id, open: false, answers: 1 },
  ]);
  const next = await enter(api);
  expect(next).toMatchObject({ floor: 1, questionNo: 1 });
  expect(next.id).not.toBe(run.id);

  const { api: other } = await player([library]);
  expect(await refusal(end(other, next))).toBe("404 not_found");
});

test("the challenge of a day that is ended is over for the day", async () => {
  const { api } = await player([library]);
  const run = await enter(api, true);
  await ok(end(api, run));
  expect(await refusal(api.runs.$post({ json: { daily: true } }))).toBe("409 day_done");
  expect(await ok(api.daily.$get({ query: {} }))).toMatchObject({
    mine: { ended: true, floor: 1 },
  });
});

test("each question of a run can be looked at again", async () => {
  const { api } = await player([library]);
  let run = await enter(api);
  for (const right of [true, false])
    ({ run } = await ok(send(api, run.id, run.questionNo, solve(run.question, right))));
  const { answers } = await ok(api.runs[":id"].$get({ param: paramOf(run) }));
  const look = (who: Api, no: number) =>
    who.runs[":id"].answers[":no"].$get({ param: { ...paramOf(run), no: String(no) } });
  expect(await ok(look(api, 1))).toEqual(answers[0]);
  expect(await ok(look(api, 2))).toMatchObject({ no: 2, runId: run.id, correct: false });
  // The one they are at isn't told.
  expect(await refusal(look(api, 3))).toBe("404 not_found");
  const { api: other } = await player([library]);
  expect(await refusal(look(other, 1))).toBe("404 not_found");
});

test("all that went wrong, in whatever run, the last first, and looked for", async () => {
  const { api, id: user_id } = await player([library]);
  const [first] = words;
  const story = await addQuestion("context", [first?.id ?? 0], {
    story: `Nobody saw the 100% [[${first?.text}]] lantern.`,
    meaning: "灯笼",
    distractors: ["甲", "乙", "丙"],
    why: "",
  });
  // A minute after each other, half of them in one run and half in another; every tenth is right.
  const questions = [story];
  for (const { id } of words.slice(1, 45)) questions.push(await questionOf("context", id));
  const wrong: string[] = [];
  for (const [part, some] of [questions.slice(0, 20), questions.slice(20)].entries()) {
    const run = {
      user_id,
      question_id: story,
      hp: 0,
      enemy_hp: 1,
      enemy_max_hp: 1,
      enemy_attack: 1,
    };
    const { id: run_id } = await db
      .insertInto("runs")
      .values({ ...run, ended_at: new Date() })
      .returning("id")
      .executeTakeFirstOrThrow();
    const answers = some.map((question_id, i) => {
      const nth = 20 * part + i;
      const correct = nth % 10 === 9;
      if (!correct) wrong.unshift(words[nth]?.text ?? "");
      return {
        run_id,
        no: i + 1,
        user_id,
        question_id,
        floor: 1,
        correct,
        given: JSON.stringify({ type: "context", choice: "甲" }),
        events: "[]",
        answered_at: new Date(Date.UTC(2026, 0, 1, 0, nth)),
      };
    });
    await db.insertInto("answers").values(answers).execute();
  }
  const find = async (query: { before?: string; q?: string }) => {
    const { answers, more } = await ok(api.runs.mistakes.$get({ query }));
    return { found: answers.map((item) => item.words[0]?.text), more, last: answers.at(-1) };
  };
  const page = await find({});
  expect(page).toMatchObject({ found: wrong.slice(0, 30), more: true });
  const rest = await find({ before: page.last?.answeredAt ?? "" });
  expect(rest).toMatchObject({ found: wrong.slice(30), more: false });

  // By what it means, by what is written there however the word is marked, and by the word.
  for (const q of ["灯笼", `100% ${first?.text} LANTERN`, ` ${first?.text.toUpperCase()}`])
    expect((await find({ q })).found).toEqual([first?.text]);
  // Not by what it is called in the database, nor by what stands for anything.
  for (const q of ["distractors", "1_0", "100%%"]) expect((await find({ q })).found).toEqual([]);
  const { api: other } = await player([library]);
  expect(await ok(other.runs.mistakes.$get({ query: {} }))).toEqual({ answers: [], more: false });
});
