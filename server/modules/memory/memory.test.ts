import { sql } from "kysely";
import { beforeAll, expect, test } from "vitest";
import { ok } from "../../../test/client.ts";
import { addLibrary, player, remembered, wordsOf } from "../../../test/fixtures.ts";
import { answered, type Api, enter, put, questionOf, send, solve } from "../../../test/play.ts";
import { db } from "../../platform/db.ts";

let library = 0;
let words: { id: number; text: string }[] = [];
beforeAll(async () => {
  ({ id: library, words } = await addLibrary("cet4", wordsOf("four", 80)));
});

// Answers an hour ago about so many words, right before the story can have been read.
async function knewMany(userId: number, count: number) {
  const [word] = words;
  await answered(
    userId,
    await questionOf("context", word?.id),
    count,
    new Date(Date.now() - 3.6e6),
  );
  await sql`INSERT INTO reviews (run_id, no, word_id, how)
    SELECT run_id, no, ${word?.id}, 'known' FROM answers WHERE user_id = ${userId}`.execute(db);
}

// Has someone answer about these words, one after another, and says after each when it comes back and
// where new ones should come from.
async function asker(api: Api, userId: number) {
  const run = await enter(api);
  let no = 0;
  return async (word: { id: number } | undefined, right: boolean, ms = 20_000) => {
    await put(run.id, await questionOf("context", word?.id));
    const { question } = await enter(api);
    await ok(send(api, run.id, ++no, solve(question, right), ms));
    return db
      .selectFrom("user_words as uw")
      .innerJoin("users as u", "u.id", "uw.user_id")
      .select([
        sql<number>`(extract(epoch FROM uw.due_at - now()) / 86400)::float8`.as("days"),
        "u.reach",
      ])
      .where("uw.user_id", "=", userId)
      .where("uw.word_id", "=", word?.id ?? 0)
      .executeTakeFirstOrThrow();
  };
}

test("a word they must have known all along rests for weeks, one they may have guessed for days", async () => {
  const { api, id } = await player([library]);
  const ask = await asker(api, id);
  // Nobody knows yet where they stand.
  const { days } = await ask(words[1], true);
  expect(days).toBeGreaterThan(3);
  expect(days).toBeLessThan(7);
  expect((await ask(words[2], false)).days).toBeLessThan(0.01);
  await knewMany(id, 12);
  expect((await ask(words[3], true)).days).toBeGreaterThan(30);
  expect((await ask(words[4], false)).days).toBeLessThan(0.01);
});

test("what someone gets right makes new words rarer, and what they get wrong more common", async () => {
  const { api, id } = await player([library]);
  const ask = await asker(api, id);
  const first = await ask(words[1], true, 100);
  const second = await ask(words[2], true, 100);
  expect(second.reach).toBeGreaterThan(first.reach);
  const third = await ask(words[3], false);
  expect(third.reach).toBeLessThan(second.reach);
  // They have met this one before.
  expect((await ask(words[3], true, 100)).reach).toBe(third.reach);
});

test("a word someone has looked up isn't taken for known, and says nothing of the others", async () => {
  const { api, id } = await player([library]);
  await knewMany(id, 12);
  const ask = await asker(api, id);
  const { reach } = await ask(words[1], true);
  const looked = [words[2], words[3]].map((word) => word?.id ?? 0);
  const question_id = await questionOf("context", looked[0]);
  await db
    .insertInto("lookups")
    .values(looked.map((word_id) => ({ user_id: id, word_id, question_id })))
    .execute();
  expect((await ask(words[2], false)).reach).toBeCloseTo(reach);
  const right = await ask(words[3], true);
  expect(right.reach).toBeCloseTo(reach);
  expect(right.days).toBeLessThan(7);
  expect((await ask(words[4], false)).reach).toBeLessThan(reach);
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
  const [first] = await answer(1, true, 9000);
  expect(first).toMatchObject({ word_id: word?.id, how: "right", days: null, hinted: false });
  expect(first?.ms).toBe(9000);
  // Of a beginner nobody would think that they knew it.
  expect(first?.expected).toBeGreaterThan(0);
  expect(first?.expected).toBeLessThan(0.5);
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
