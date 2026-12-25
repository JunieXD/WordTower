import { sql } from "kysely";
import { costOf, STRENGTHS, type Upgrade } from "../../../shared/battle.ts";
import { HERO_IDS } from "../../../shared/cast.ts";
import { dayStart } from "../../../shared/day.ts";
import { db } from "../../platform/db.ts";
import { AppError } from "../../platform/errors.ts";
import type { Viewer } from "../../platform/http.ts";
import { today } from "../goals/service.ts";
import { isLearned } from "../libraries/service.ts";
import { questionsLeft } from "../limits/service.ts";

// Questions answered today, and the days in a row before it on which there were any.
async function daysOf(userId: number) {
  const start = dayStart(new Date());
  const { rows } = await sql<{ today: number; before: number }>`
    WITH RECURSIVE days AS (
      SELECT 0 AS back
      UNION ALL
      SELECT back + 1 FROM days WHERE EXISTS (
        SELECT 1 FROM answers WHERE user_id = ${userId}
          AND answered_at >= ${start}::timestamptz - (back + 1) * interval '24 hours'
          AND answered_at < ${start}::timestamptz - back * interval '24 hours'))
    SELECT max(back) AS before,
      (SELECT count(*) FROM answers WHERE user_id = ${userId} AND answered_at >= ${start}) AS today
    FROM days`.execute(db);
  return rows[0] ?? { today: 0, before: 0 };
}

export async function profileOf(viewer: Viewer) {
  const { id } = viewer;
  const [user, words, climbing, left, days, goals, bought] = await Promise.all([
    db
      .selectFrom("users")
      .select([
        "id",
        "username",
        "hero",
        "exp",
        "coins",
        "hp_level as hp",
        "attack_level as attack",
        "crit_level as crit",
        "best_floor as bestFloor",
      ])
      .where("id", "=", id)
      .executeTakeFirstOrThrow(),
    // What they have met, and of that what is due in the libraries they learn from.
    db
      .selectFrom("user_words as uw")
      .select(({ fn }) => [
        fn.countAll().as("learned"),
        fn
          .countAll()
          .filterWhere("uw.due_at", "<=", sql<Date>`now()`)
          .filterWhere("uw.known_at", "is", null)
          .filterWhere(isLearned(id, "uw.word_id"))
          .as("due"),
      ])
      .where("uw.user_id", "=", id)
      .executeTakeFirstOrThrow(),
    db
      .selectFrom("runs")
      .select(["floor", "hp"])
      .where("user_id", "=", id)
      .where("day", "is", null)
      .where("ended_at", "is", null)
      .executeTakeFirst(),
    questionsLeft(viewer),
    daysOf(id),
    today(db, id),
    db.selectFrom("user_heroes").select("hero").where("user_id", "=", id).execute(),
  ]);
  const { hp, attack, crit, hero, ...rest } = user;
  const has = (one: string) => one === "knight" || bought.some((row) => row.hero === one);
  return {
    ...rest,
    // Who they play as, and whom they could.
    hero: HERO_IDS.find((one) => one === hero) ?? "knight",
    heroes: HERO_IDS.filter(has),
    goals,
    levels: { hp, attack, crit },
    learned: Number(words.learned),
    due: Number(words.due),
    // The climb they are in the middle of.
    climbing: climbing ?? null,
    // Questions they can still answer: in all without an account, today with one.
    left,
    today: days.today,
    // Days in a row, with today once there is an answer.
    streak: days.before + (days.today > 0 ? 1 : 0),
  };
}

const COLUMNS = { hp: "hp_level", attack: "attack_level", crit: "crit_level" } as const;

export async function upgrade(viewer: Viewer, stat: Upgrade) {
  const column = COLUMNS[stat];
  await db.transaction().execute(async (trx) => {
    const { [column]: level, coins } = await trx
      .selectFrom("users")
      .select(["coins", column])
      .where("id", "=", viewer.id)
      .forUpdate()
      .executeTakeFirstOrThrow();
    if (level >= STRENGTHS[stat].most) throw new AppError(409, "at_most", "已达到上限");
    if (coins < costOf(level)) throw new AppError(409, "cannot_afford", "金币不足");
    await trx
      .updateTable("users")
      .set({ coins: coins - costOf(level), [column]: level + 1 })
      .where("id", "=", viewer.id)
      .execute();
    // More health is there at once, in the middle of a climb too.
    if (stat === "hp") {
      await trx
        .updateTable("runs")
        .set((eb) => ({ hp: eb("hp", "+", STRENGTHS.hp.step) }))
        .where("user_id", "=", viewer.id)
        .where("day", "is", null)
        .where("ended_at", "is", null)
        .execute();
    }
  });
  return profileOf(viewer);
}
