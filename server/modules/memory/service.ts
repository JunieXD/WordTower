import { type Selectable, sql } from "kysely";
import { DefaultScheduler, Rating } from "ts-fsrs";
import type { UserWords } from "../../../db/types.ts";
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

export function gradeOf(how: Recall["how"], first: boolean) {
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

// A word someone was asked about, with what was known of it before: nothing when it was the first time.
export type Review = Recall & {
  before: {
    days: number;
    stability: number;
    stability_fast: number;
    difficulty: number;
    // How likely they were to know it.
    expected: number;
  } | null;
};

const DAY = 86_400_000;

// A few words that are forgotten again and again would take the time of many others. From the second
// time on they rest for a week. The numbers are from a simulation, as those of moveReach below.
const FORGOTTEN_OFTEN = 2;
const REST_DAYS = 7;
const dueAfter = (after: Card, how: Recall["how"], now: Date) =>
  how === "wrong" && after.lapses >= FORGOTTEN_OFTEN
    ? new Date(Math.max(after.dueAt.getTime(), now.getTime() + REST_DAYS * DAY))
    : after.dueAt;

// How likely someone is to know a word now.
export function chanceNow(
  row: Pick<
    Selectable<UserWords>,
    "stability" | "stability_fast" | "difficulty" | "last_review_at"
  >,
  now: Date,
) {
  const { stability, stability_fast: stabilityFast, difficulty } = row;
  return scheduler.model.forgettingCurve(
    { stability, stabilityFast, difficulty },
    daysSince(row.last_review_at, now),
  );
}
const daysSince = (then: Date, now: Date) => Math.max(0, now.getTime() - then.getTime()) / DAY;

// Works out when each of the words comes back, and says how it stood with them before.
export async function remember(
  trx: Executor,
  userId: number,
  recalls: Recall[],
  now: Date,
): Promise<Review[]> {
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
      due_at: dueAfter(after, how, now),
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
  // Whoever is wrong about a word they said they know doesn't, after all.
  await trx
    .updateTable("user_words")
    .set({ known_at: null })
    .where("user_id", "=", userId)
    .where("known_at", "is not", null)
    .where((eb) =>
      eb.or(
        recalls
          .filter(({ how }) => how === "wrong")
          .map(({ wordId }) => eb("word_id", "=", wordId)),
      ),
    )
    .execute();
  return recalls.map((recall) => {
    const row = known.find((word) => word.word_id === recall.wordId);
    if (!row) return { ...recall, before: null };
    const { stability, stability_fast, difficulty } = row;
    const days = daysSince(row.last_review_at, now);
    const expected = chanceNow(row, now);
    return { ...recall, before: { days, stability, stability_fast, difficulty, expected } };
  });
}

// New words come from around someone's reach, the place by frequency of those they get right about
// two times in three on first sight: what they know already would waste their time, and what is far
// beyond them only gets them killed. Every new word moves it by so many steps of 8%, the first ones
// by larger steps, for nobody knows yet where to look. The numbers are from scripts/simulate.ts.
const MOVES = { known: 2, right: 1, partly: 0, wrong: -2.5 };
const STEPS = [
  { before: 15, times: 2.5 },
  { before: 40, times: 1.5 },
];

export async function moveReach(trx: Executor, userId: number, how: Recall["how"]) {
  const { met } = await trx
    .selectFrom("user_words")
    .select(({ fn }) => fn.countAll<number>().as("met"))
    .where("user_id", "=", userId)
    .executeTakeFirstOrThrow();
  const times = STEPS.find(({ before }) => met <= before)?.times ?? 1;
  const move = Math.exp(0.08 * times * MOVES[how]);
  await trx
    .updateTable("users")
    .set({ reach: sql`least(40000, greatest(100, reach * ${move}::float8))` })
    .where("id", "=", userId)
    .execute();
}
