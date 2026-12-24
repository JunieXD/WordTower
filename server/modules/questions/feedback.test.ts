import { expect, test } from "vitest";
import { ok, refusal } from "../../../test/client.ts";
import { addLibrary, player, wordsOf } from "../../../test/fixtures.ts";
import { enter, put, questionOf, send, solve } from "../../../test/play.ts";
import { db } from "../../platform/db.ts";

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
