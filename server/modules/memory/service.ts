import { type Selectable, sql } from "kysely";
import { DefaultScheduler, Rating } from "ts-fsrs";
import type { UserWords } from "../../../db/types.ts";
import type { Question } from "../../../shared/schemas.ts";
import { db, type Executor } from "../../platform/db.ts";
import { levelFrom, RAREST, type Sight } from "./level.ts";

// When each word should come back, by FSRS, the algorithm Anki uses. There everyone says of every
// answer how easy it was; here nobody is asked to, for the answers tell, together with how likely
// they are to have known the word before they met it here (level.ts).
const scheduler = await DefaultScheduler();

type Card = ReturnType<typeof scheduler.newCard>;
const STATES = [0, 1, 2, 3] as const;

export type Recall = {
  wordId: number;
  // `partly`: the word itself was right, what was made of it wasn't.
  how: "wrong" | "partly" | "right" | "known";
};

// A word they are this likely to have known all along is looked at again after two months, to be on
// the safe side, and the others they get right on first sight after five days.
const SURE = 0.9;

export function gradeOf(how: Recall["how"], knew: number) {
  switch (how) {
    case "wrong":
      return Rating.Again;
    case "partly":
      return Rating.Hard;
    case "right":
    case "known":
      return knew >= SURE ? Rating.Easy : Rating.Good;
  }
}

export type Review = Recall & {
  // How likely they were to know it: from memory, or before they ever met it here.
  expected: number;
  // How it stood with the word before; null when it was the first time.
  before: { days: number; stability: number; stability_fast: number; difficulty: number } | null;
};

const DAY = 86_400_000;

// A few words that are forgotten again and again would take the time of many others. From the second
// time on they rest for a week. The numbers are from scripts/simulate.ts.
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

// How it went with the words someone met for the first time, the last ones first: those in stories, for a
// cloze gets two wrong by mixing them up. The words they had looked up were asked about because they
// don't know them, so they say nothing of the others.
export async function sightsOf(trx: Executor, userId: number, most: number) {
  const { rows } = await sql<Sight>`
    SELECT w.rank, r.how
    FROM answers a
    JOIN questions q ON q.id = a.question_id AND q.type = 'context'
    JOIN reviews r USING (run_id, no)
    JOIN words w ON w.id = r.word_id
    WHERE a.user_id = ${userId} AND r.days IS NULL AND w.rank IS NOT NULL AND NOT EXISTS (
      SELECT 1 FROM lookups l
      WHERE l.user_id = a.user_id AND l.word_id = r.word_id AND l.looked_at < a.answered_at)
    ORDER BY a.answered_at DESC LIMIT ${most}`.execute(trx);
  return rows;
}

// So many of the last say where someone stands, for they may get better in the meantime.
export const SIGHTS = 100;

// How likely they are to have known each of these words before they met it just now. A story also
// tells where new words should come from.
async function knewBefore(trx: Executor, userId: number, fresh: Recall[], story: boolean) {
  const { rows: words } = await sql<{ id: number; rank: number | null; lookedUp: boolean }>`
    SELECT w.id, w.rank, EXISTS (
      SELECT 1 FROM lookups l WHERE l.user_id = ${userId} AND l.word_id = w.id) AS "lookedUp"
    FROM words w WHERE w.id = ANY(${fresh.map(({ wordId }) => wordId)}::int[])`.execute(trx);
  const sights = await sightsOf(trx, userId, SIGHTS - 1);
  const judged = fresh.map(({ wordId, how }) => {
    const { rank = null, lookedUp = false } = words.find(({ id }) => id === wordId) ?? {};
    return { wordId, how, rank, lookedUp };
  });
  if (story)
    for (const { rank, how, lookedUp } of judged)
      if (rank !== null && !lookedUp) sights.push({ rank, how });
  const { reach, knew } = levelFrom(sights);
  if (story) await trx.updateTable("users").set({ reach }).where("id", "=", userId).execute();
  return new Map(
    judged.map(({ wordId, how, rank, lookedUp }) => [
      wordId,
      lookedUp ? 0 : knew({ rank: rank ?? RAREST, how }),
    ]),
  );
}

// Works out when each of the words comes back, and says how it stood with them before.
export async function remember(
  trx: Executor,
  userId: number,
  recalls: Recall[],
  now: Date,
  type?: Question["type"],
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
    // Someone may be looking one of them up on another device.
    .forUpdate()
    .execute();
  const fresh = recalls.filter(({ wordId }) => !known.some((word) => word.word_id === wordId));
  const knew =
    fresh.length > 0
      ? await knewBefore(trx, userId, fresh, type === "context")
      : new Map<number, number>();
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
    const grade = gradeOf(how, knew.get(wordId) ?? 0);
    const { card: after } = scheduler.review({ card, grade, now });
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
  return recalls.map((recall) => {
    const row = known.find((word) => word.word_id === recall.wordId);
    if (!row) return { ...recall, expected: knew.get(recall.wordId) ?? 0, before: null };
    const { stability, stability_fast, difficulty } = row;
    const days = daysSince(row.last_review_at, now);
    return {
      ...recall,
      expected: chanceNow(row, now),
      before: { days, stability, stability_fast, difficulty },
    };
  });
}

// Whoever looks up a word they have met doesn't know it any more, whatever was made of it so far,
// unless they were asked about it just now and want to read on. It comes back after a while, like a
// new one they have looked up.
export async function lookedUpAgain(userId: number, wordId: number) {
  await db.transaction().execute(async (trx) => {
    const mine = trx
      .selectFrom("user_words")
      .where("user_id", "=", userId)
      .where("word_id", "=", wordId)
      .where("last_review_at", "<", sql<Date>`now() - interval '1 hour'`);
    if (!(await mine.select("word_id").forUpdate().executeTakeFirst())) return;
    await remember(trx, userId, [{ wordId, how: "wrong" }], new Date());
    await trx
      .updateTable("user_words")
      .set({ due_at: sql<Date>`greatest(due_at, now() + interval '1 hour')` })
      .where("user_id", "=", userId)
      .where("word_id", "=", wordId)
      .execute();
  });
}
