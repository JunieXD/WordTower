import { sql } from "kysely";
import { beforeAll, expect, test } from "vitest";
import { ok } from "../../../test/client.ts";
import { addLibrary, player, remembered, wordsOf } from "../../../test/fixtures.ts";
import { enter, put, questionOf, send, solve } from "../../../test/play.ts";
import { db } from "../../platform/db.ts";
import { moveReach } from "./service.ts";

let library = 0;
let words: { id: number; text: string }[] = [];
beforeAll(async () => {
  ({ id: library, words } = await addLibrary("cet4", wordsOf("four", 80)));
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

test("each answer is kept with its time, and with how likely the word was to be known", async () => {
  const { api, id } = await player([library]);
  const run = await enter(api);
  const [word] = words;
  const question = await questionOf("context", word?.id);
  const answer = async (no: number, right: boolean, ms: number) => {
    await put(run.id, question);
    const { question: asked } = await enter(api);
    await ok(send(api, run.id, no, solve(asked, right), ms));
    return db
      .selectFrom("reviews")
      .innerJoin("answers", (join) =>
        join.onRef("answers.run_id", "=", "reviews.run_id").onRef("answers.no", "=", "reviews.no"),
      )
      .select(["word_id", "how", "days", "expected", "ms", "hinted"])
      .where("reviews.run_id", "=", run.id)
      .where("reviews.no", "=", no)
      .execute();
  };
  expect(await answer(1, true, 9000)).toEqual([
    { word_id: word?.id, how: "right", days: null, expected: null, ms: 9000, hinted: false },
  ]);
  const later = async (days: number) => {
    await sql`UPDATE user_words SET last_review_at = last_review_at - ${days} * interval '1 day'
      WHERE user_id = ${id}`.execute(db);
  };
  await later(2);
  const [second] = await answer(2, false, 4000);
  expect(second).toMatchObject({ how: "wrong", ms: 4000 });
  expect(second?.days).toBeCloseTo(2, 2);
  // After two days they knew it more likely than not, and after another ten hardly any more.
  expect(second?.expected).toBeGreaterThan(0.5);
  expect(second?.expected).toBeLessThan(1);
  await later(10);
  const [third] = await answer(3, true, 100);
  expect(third).toMatchObject({ how: "known" });
  expect(third?.expected).toBeLessThan(second?.expected ?? 0);
});

test("nobody knows at first where someone stands, so the first words tell more than later ones", async () => {
  const { id } = await player([library]);
  const move = async (met: number) => {
    await db.deleteFrom("user_words").where("user_id", "=", id).execute();
    await db
      .insertInto("user_words")
      .values(words.slice(0, met).map((word) => remembered(id, word.id)))
      .execute();
    await db.updateTable("users").set({ reach: 1000 }).where("id", "=", id).execute();
    await moveReach(db, id, "right");
    const { reach } = await db
      .selectFrom("users")
      .select("reach")
      .where("id", "=", id)
      .executeTakeFirstOrThrow();
    return reach;
  };
  const [first, soon, later] = [await move(1), await move(30), await move(70)];
  expect(first).toBeGreaterThan(soon);
  expect(soon).toBeGreaterThan(later);
  expect(later).toBeGreaterThan(1000);
});

test("a word that is forgotten again and again rests for a week", async () => {
  const { api, id } = await player([library]);
  const run = await enter(api);
  const [word] = words;
  const question = await questionOf("context", word?.id);
  const daysAfter = async (no: number, lapses: number) => {
    await db.deleteFrom("user_words").where("user_id", "=", id).execute();
    await db
      .insertInto("user_words")
      .values(remembered(id, word?.id ?? 0, { lapses }))
      .execute();
    await put(run.id, question);
    const { question: asked } = await enter(api);
    await ok(send(api, run.id, no, solve(asked, false)));
    const { due_at } = await db
      .selectFrom("user_words")
      .select("due_at")
      .where("user_id", "=", id)
      .executeTakeFirstOrThrow();
    return (due_at.getTime() - Date.now()) / 86_400_000;
  };
  expect(await daysAfter(1, 0)).toBeLessThan(0.1);
  expect(await daysAfter(2, 1)).toBeCloseTo(7, 1);
});
