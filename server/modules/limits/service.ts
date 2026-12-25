import { sql } from "kysely";
import { dayOf, dayStart } from "../../../shared/day.ts";
import { DAILY_QUESTIONS, DAILY_TRANSLATIONS, type Stop, TRIAL } from "../../../shared/limits.ts";
import { db } from "../../platform/db.ts";
import { env } from "../../platform/env.ts";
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

// Whether to ask someone for a translation, which the model has to mark: not without an account,
// not when they have had their share, and not when the day's credits for everyone are used up.
export async function mayTranslate({ id, username }: Viewer) {
  if (username === null) return false;
  const { calls, credits } = await db
    .selectFrom("model_usage")
    .select((eb) => [
      eb.fn
        .coalesce(eb.fn.sum<number>("calls").filterWhere("user_id", "=", id), sql.lit(0))
        .as("calls"),
      eb.fn.coalesce(eb.fn.sum<number>("credits"), sql.lit(0)).as("credits"),
    ])
    .where("day", "=", dayOf(new Date()))
    .executeTakeFirstOrThrow();
  return calls < DAILY_TRANSLATIONS && credits < env.MODEL_CREDITS_A_DAY;
}

export async function spent(userId: number, credits: number) {
  await db
    .insertInto("model_usage")
    .values({ day: dayOf(new Date()), user_id: userId, calls: 1, credits })
    .onConflict((oc) =>
      oc.columns(["day", "user_id"]).doUpdateSet((eb) => ({
        calls: eb("model_usage.calls", "+", 1),
        credits: eb("model_usage.credits", "+", credits),
      })),
    )
    .execute();
}
