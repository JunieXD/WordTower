import { sql } from "kysely";
import { UPGRADE_COST, UPGRADES, type Upgrade } from "../../../shared/battle.ts";
import { db } from "../../platform/db.ts";
import { AppError } from "../../platform/errors.ts";

export async function profileOf(userId: number) {
  const [user, words, climbing] = await Promise.all([
    db
      .selectFrom("users")
      .select([
        "id",
        "username",
        "exp",
        "coins",
        "max_hp as maxHp",
        "attack",
        "crit",
        "best_floor as bestFloor",
      ])
      .where("id", "=", userId)
      .executeTakeFirstOrThrow(),
    // What they have met, and of that what is due in the libraries they learn from.
    db
      .selectFrom("user_words as uw")
      .select(({ fn }) => [
        fn.countAll().as("learned"),
        fn
          .countAll()
          .filterWhere("uw.due_at", "<=", sql<Date>`now()`)
          .filterWhere(
            sql<boolean>`EXISTS (SELECT 1 FROM user_libraries ul JOIN library_words lw USING (library_id)
              WHERE ul.user_id = uw.user_id AND lw.word_id = uw.word_id)`,
          )
          .as("due"),
      ])
      .where("uw.user_id", "=", userId)
      .executeTakeFirstOrThrow(),
    db
      .selectFrom("runs")
      .select(["floor", "hp"])
      .where("user_id", "=", userId)
      .where("day", "is", null)
      .where("ended_at", "is", null)
      .executeTakeFirst(),
  ]);
  return {
    ...user,
    learned: Number(words.learned),
    due: Number(words.due),
    // The climb they are in the middle of.
    climbing: climbing ?? null,
  };
}

const COLUMNS = { hp: "max_hp", attack: "attack", crit: "crit" } as const;

export async function upgrade(userId: number, stat: Upgrade) {
  const column = COLUMNS[stat];
  await db.transaction().execute(async (trx) => {
    const { numUpdatedRows } = await trx
      .updateTable("users")
      .set((eb) => ({
        coins: eb("coins", "-", UPGRADE_COST),
        [column]: eb(column, "+", UPGRADES[stat]),
      }))
      .where("id", "=", userId)
      .where("coins", ">=", UPGRADE_COST)
      .$if(stat === "crit", (qb) => qb.where("crit", "<", 100))
      .executeTakeFirst();
    if (numUpdatedRows === 0n) throw new AppError(409, "cannot_afford", "金币不够，或者已经升满了");
    // More health is there at once, in the middle of a climb too.
    if (stat === "hp") {
      await trx
        .updateTable("runs")
        .set((eb) => ({ hp: eb("hp", "+", UPGRADES.hp) }))
        .where("user_id", "=", userId)
        .where("day", "is", null)
        .where("ended_at", "is", null)
        .execute();
    }
  });
  return profileOf(userId);
}
