import { beforeAll, expect, test } from "vitest";
import { coinsOf, FIRST_COINS } from "../../../shared/battle.ts";
import { DAILY_QUESTIONS } from "../../../shared/limits.ts";
import type { Answer } from "../../../shared/schemas.ts";
import { ok, refusal, visitor } from "../../../test/client.ts";
import { addLibrary, player, wordsOf } from "../../../test/fixtures.ts";
import { enter, send, solve } from "../../../test/play.ts";
import { db } from "../../platform/db.ts";

let library = 0;
let words: { id: number; text: string }[] = [];
beforeAll(async () => {
  ({ id: library, words } = await addLibrary("cet4", wordsOf("four", 80)));
});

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
  // Five for the floor, and more for the first of its kind.
  let coins = 5 + FIRST_COINS;
  expect(run).toMatchObject({ floor: 2, exp: 10 * answers, coins });
  // Each word met with the question it was met in.
  const { words: met } = await ok(api.words.met.$get({ query: {} }));
  const [about] = await ok(api.words.met[":id"].$get({ param: { id: String(met[0]?.id) } }));
  expect(about).toMatchObject({ type: "context", correct: true, words: [{ text: met[0]?.text }] });
  expect(await ok(api.me.$get())).toMatchObject({
    exp: 10 * answers,
    coins,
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
    coins += coinsOf(result.events);
    ({ run } = result);
  }
  expect(run).toMatchObject({ hp: 0, floor: 2, question: null, record: true });
  // Over is over: one more right answer to the last question earns nothing.
  expect(await refusal(send(api, run.id, run.questionNo, solve(question, true)))).toBe(
    "409 question_changed",
  );
  expect(await ok(api.me.$get())).toMatchObject({ climbing: null, exp: 10 * answers, coins });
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
