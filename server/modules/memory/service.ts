import { sql } from "kysely";
import { DefaultScheduler, Rating } from "ts-fsrs";
import type { Executor } from "../../platform/db.ts";

// When each word should come back, by FSRS, the algorithm Anki uses. It takes an answer to come
// from memory alone; here there is a story to work the meaning out from and three others to rule
// out. So the first time someone gets a word right counts for little, unless they were too fast to
// have read the story: it comes back the next day instead of in five.
const scheduler = await DefaultScheduler();

type Card = ReturnType<typeof scheduler.newCard>;
const STATES = [0, 1, 2, 3] as const;

export type Recall = {
  wordId: number;
  // `partly`: the word itself was right, what was made of it wasn't.
  how: "wrong" | "partly" | "right" | "known";
};

function gradeOf(how: Recall["how"], first: boolean) {
  switch (how) {
    case "wrong":
      return Rating.Again;
    case "partly":
      return Rating.Hard;
    case "right":
      return first ? Rating.Hard : Rating.Good;
    case "known":
      return Rating.Good;
  }
}

// Says which of the words someone was asked about for the first time.
export async function remember(trx: Executor, userId: number, recalls: Recall[], now: Date) {
  const known = await trx
    .selectFrom("user_words")
    .selectAll()
    .where("user_id", "=", userId)
    .where(
      "word_id",
      "in",
      recalls.map((recall) => recall.wordId),
    )
    .execute();
  const rows = recalls.map(({ wordId, how }) => {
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
    const { card: after } = scheduler.review({ card, grade: gradeOf(how, !row), now });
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
  return recalls.filter(({ wordId }) => !known.some((word) => word.word_id === wordId));
}

// New words come from around someone's reach, the place by frequency of those they get right
// three times in four on first sight: what they know already would waste their time, and what is
// far beyond them only gets them killed. Every new word moves it by so many steps of 8%.
const MOVES = { known: 2, right: 1, partly: 0, wrong: -3 };

export async function moveReach(trx: Executor, userId: number, how: Recall["how"]) {
  await trx
    .updateTable("users")
    .set({
      reach: sql`least(40000, greatest(100, reach * ${Math.exp(0.08 * MOVES[how])}::float8))`,
    })
    .where("id", "=", userId)
    .execute();
}
