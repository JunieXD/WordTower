import { DefaultScheduler, Rating } from "ts-fsrs";
import type { Executor } from "../../platform/db.ts";

// When each word should come back, by FSRS, the algorithm Anki uses: right answers push it
// further and further away, a wrong one brings it back within minutes.
const scheduler = await DefaultScheduler();

type Card = ReturnType<typeof scheduler.newCard>;
const STATES = [0, 1, 2, 3] as const;

export async function remember(
  trx: Executor,
  userId: number,
  answers: { wordId: number; correct: boolean }[],
  now: Date,
) {
  const known = await trx
    .selectFrom("user_words")
    .selectAll()
    .where("user_id", "=", userId)
    .where(
      "word_id",
      "in",
      answers.map((answer) => answer.wordId),
    )
    .execute();
  const rows = answers.map(({ wordId, correct }) => {
    const row = known.find((word) => word.word_id === wordId);
    const before = scheduler.newCard({ now });
    const card: Card = row
      ? {
          ...before,
          stability: row.stability,
          stabilityFast: row.stability_fast,
          difficulty: row.difficulty,
          state: STATES[row.state] ?? 0,
          scheduleStatus: row.schedule_status,
          learningStep: row.learning_step,
          scheduledDays: row.scheduled_days,
          reps: row.reps,
          lapses: row.lapses,
          dueAt: row.due_at,
          lastReviewAt: row.last_review_at,
        }
      : before;
    const { card: after } = scheduler.review({
      card,
      grade: correct ? Rating.Good : Rating.Again,
      now,
    });
    return {
      user_id: userId,
      word_id: wordId,
      stability: after.stability,
      stability_fast: after.stabilityFast,
      difficulty: after.difficulty,
      state: after.state,
      schedule_status: after.scheduleStatus,
      learning_step: after.learningStep,
      scheduled_days: after.scheduledDays,
      reps: after.reps,
      lapses: after.lapses,
      due_at: after.dueAt,
      last_review_at: now,
    };
  });
  await trx
    .insertInto("user_words")
    .values(rows)
    .onConflict((oc) =>
      oc.columns(["user_id", "word_id"]).doUpdateSet((eb) => ({
        stability: eb.ref("excluded.stability"),
        stability_fast: eb.ref("excluded.stability_fast"),
        difficulty: eb.ref("excluded.difficulty"),
        state: eb.ref("excluded.state"),
        schedule_status: eb.ref("excluded.schedule_status"),
        learning_step: eb.ref("excluded.learning_step"),
        scheduled_days: eb.ref("excluded.scheduled_days"),
        reps: eb.ref("excluded.reps"),
        lapses: eb.ref("excluded.lapses"),
        due_at: eb.ref("excluded.due_at"),
        last_review_at: eb.ref("excluded.last_review_at"),
      })),
    )
    .execute();
}
