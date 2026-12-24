import { expect, test } from "vitest";
import { ok } from "../../../test/client.ts";
import { addLibrary, player, wordsOf } from "../../../test/fixtures.ts";
import { questionOf } from "../../../test/play.ts";
import { db } from "../../platform/db.ts";

test("the history: newest first, page by page", async () => {
  const { id: library, words } = await addLibrary("cet4", wordsOf("four", 12));
  const { api, id } = await player([library]);
  const question_id = await questionOf("context", words[0]?.id);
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
