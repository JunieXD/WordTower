import { sql } from "kysely";
import { costOf, STRENGTHS, type Upgrade } from "../../../shared/battle.ts";
import { db } from "../../platform/db.ts";
import { AppError } from "../../platform/errors.ts";
import type { Viewer } from "../../platform/http.ts";
import { questionsLeft } from "../limits/service.ts";

export async function profileOf(viewer: Viewer) {
  const { id } = viewer;
  const [user, words, climbing, left] = await Promise.all([
    db
      .selectFrom("users")
      .select([
        "id",
        "username",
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
          .filterWhere(
            sql<boolean>`EXISTS (SELECT 1 FROM user_libraries ul JOIN library_words lw USING (library_id)
              WHERE ul.user_id = uw.user_id AND lw.word_id = uw.word_id)`,
          )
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
  ]);
  const { hp, attack, crit, ...rest } = user;
  return {
    ...rest,
    levels: { hp, attack, crit },
    learned: Number(words.learned),
    due: Number(words.due),
    // The climb they are in the middle of.
    climbing: climbing ?? null,
    // Questions they can still answer: in all without an account, today with one.
    left,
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
    if (level >= STRENGTHS[stat].most) throw new AppError(409, "at_most", "已经升满了");
    if (coins < costOf(level)) throw new AppError(409, "cannot_afford", "金币不够");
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
