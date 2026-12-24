import { sql } from "kysely";
import { beforeAll, expect, test } from "vitest";
import { ok } from "../../../test/client.ts";
import { addLibrary, player, wordsOf } from "../../../test/fixtures.ts";
import { enter, send, solve } from "../../../test/play.ts";
import { db } from "../../platform/db.ts";

let library = 0;
beforeAll(async () => {
  ({ id: library } = await addLibrary("cet4", wordsOf("four", 80)));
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
