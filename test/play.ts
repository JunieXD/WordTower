import { ok } from "./client.ts";
import type { player } from "./fixtures.ts";
import type { AskedQuestion } from "../shared/run.ts";
import type { Answer, Fight } from "../shared/schemas.ts";
import { db } from "../server/platform/db.ts";

// Playing, as the pages do it.

export type Api = Awaited<ReturnType<typeof player>>["api"];

export const enter = (api: Api, daily = false) => ok(api.runs.$post({ json: { daily } }));

export const send = (api: Api, runId: number, no: number, answer: Answer, ms?: number) =>
  api.runs[":id"].answers.$post({
    param: { id: String(runId) },
    json: { no, answer, ...(ms !== undefined && { ms }) },
  });

// The right answer to one of the made-up words, or a wrong one.
export function solve(question: AskedQuestion | null, right: boolean): Answer {
  if (question?.type === "context")
    return { type: "context", choice: `${question.word}${right ? "是" : "甲"}` };
  if (question?.type !== "spelling" && question?.type !== "translation")
    throw new Error("Not a question these tests answer");
  // "这里有一个tagabab。"
  const word = right ? (/[a-z]+/.exec(question.zh)?.[0] ?? "") : "wrong";
  const { type } = question;
  return { type, text: type === "spelling" ? word : `Here is a ${word}.` };
}

// Asks this question next in a run.
export const put = (runId: number, questionId: number, spelling = false) =>
  db
    .updateTable("runs")
    .set({ question_id: questionId, spelling })
    .where("id", "=", runId)
    .execute();

// Has the fight of a run stand so.
export const stage = (runId: number, fight: Partial<Fight>, columns: object = {}) =>
  db
    .updateTable("runs")
    .set({ fight: JSON.stringify(fight), ...columns })
    .where("id", "=", runId)
    .execute();

export const questionOf = async (type: string, wordId = 0) =>
  (
    await db
      .selectFrom("question_words")
      .select("question_id")
      .where("type", "=", type)
      .where("word_id", "=", wordId)
      .executeTakeFirstOrThrow()
  ).question_id;

// So many answers given before, to come close to a limit.
export async function answered(
  userId: number,
  question_id: number,
  count: number,
  at = new Date(),
) {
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
