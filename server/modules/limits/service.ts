import { sql } from "kysely";
import { dayStart } from "../../../shared/day.ts";
import { DAILY_QUESTIONS, type Stop, TRIAL } from "../../../shared/limits.ts";
import { db } from "../../platform/db.ts";
import { AppError } from "../../platform/errors.ts";
import type { Viewer } from "../../platform/http.ts";

// How much of what shared/limits.ts allows someone has used. Counted from what they did, so that
// there is nothing to keep in step.

async function answered(userId: number, since: Date | null, most: number) {
  const { rows } = await sql<{ n: number }>`
    SELECT count(*) AS n FROM (
      SELECT 1 FROM answers WHERE user_id = ${userId}
        ${since ? sql`AND answered_at >= ${since}` : sql``} LIMIT ${most}) a`.execute(db);
  return rows[0]?.n ?? 0;
}

// How many questions someone can still answer: without an account ever, with one today.
export async function questionsLeft({ id, username }: Viewer) {
  return username === null
    ? TRIAL - (await answered(id, null, TRIAL))
    : DAILY_QUESTIONS - (await answered(id, dayStart(new Date()), DAILY_QUESTIONS));
}

export async function stopFor(viewer: Viewer): Promise<Stop | null> {
  if ((await questionsLeft(viewer)) > 0) return null;
  return viewer.username === null ? "trial" : "day";
}

export function stopped(stop: Stop) {
  return stop === "trial"
    ? new AppError(403, "trial_over", "试玩题数已用完，注册后可以继续，现有进度会保留")
    : new AppError(403, "day_full", `今天已答满 ${DAILY_QUESTIONS} 题，明天早上 6 点后可以继续`);
}
