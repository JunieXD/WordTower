import { sql } from "kysely";
import { db } from "../../platform/db.ts";
import { AppError } from "../../platform/errors.ts";

// So many people reporting a question take it out of use.
export const REPORTS_TO_RETIRE = 2;

export async function giveFeedback(
  userId: number,
  questionId: number,
  feedback: { rating?: number | undefined; report?: string | undefined },
) {
  const asked = await db
    .selectFrom("answers")
    .select("no")
    .where("user_id", "=", userId)
    .where("question_id", "=", questionId)
    .executeTakeFirst();
  if (!asked) throw new AppError(404, "not_found", "只能评价已经作答的题目");
  await db.transaction().execute(async (trx) => {
    await trx
      .insertInto("question_feedback")
      .values({ user_id: userId, question_id: questionId, ...feedback })
      .onConflict((oc) =>
        oc
          .columns(["question_id", "user_id"])
          .doUpdateSet({ ...feedback, updated_at: sql<Date>`now()` }),
      )
      .execute();
    if (feedback.report === undefined) return;
    const { reports } = await trx
      .selectFrom("question_feedback")
      .select(({ fn }) => fn.count<number>("report").as("reports"))
      .where("question_id", "=", questionId)
      .executeTakeFirstOrThrow();
    if (reports >= REPORTS_TO_RETIRE) {
      await trx
        .updateTable("question_words")
        .set({ retired: true })
        .where("question_id", "=", questionId)
        .execute();
    }
  });
}
