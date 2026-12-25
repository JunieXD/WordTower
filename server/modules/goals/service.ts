import { dayOf } from "../../../shared/day.ts";
import { type Day, GOALS, reached } from "../../../shared/goals.ts";
import type { BattleEvent } from "../../../shared/schemas.ts";
import type { Executor } from "../../platform/db.ts";

const NOTHING: Day = { correct: 0, reviewed: 0, combo: 0 };

// How far someone is with the goals of today.
export async function today(executor: Executor, userId: number): Promise<Day> {
  const row = await executor
    .selectFrom("user_days")
    .select(["correct", "reviewed", "combo"])
    .where("user_id", "=", userId)
    .where("day", "=", dayOf(new Date()))
    .executeTakeFirst();
  return row ?? NOTHING;
}

// Counts an answer for them, and says which it has reached.
export async function count(
  trx: Executor,
  userId: number,
  { correct, reviewed, combo }: Day,
): Promise<BattleEvent[]> {
  if (correct + reviewed === 0) return [];
  const before = await today(trx, userId);
  const after = {
    correct: before.correct + correct,
    reviewed: before.reviewed + reviewed,
    combo: Math.max(before.combo, combo),
  };
  await trx
    .insertInto("user_days")
    .values({ user_id: userId, day: dayOf(new Date()), ...after })
    .onConflict((oc) => oc.columns(["user_id", "day"]).doUpdateSet(after))
    .execute();
  return reached(before, after).map((goal) => ({ type: "goal", goal, coins: GOALS[goal].coins }));
}
