import { type Hero, HEROES } from "../../../shared/cast.ts";
import { db } from "../../platform/db.ts";
import { AppError } from "../../platform/errors.ts";
import type { Viewer } from "../../platform/http.ts";
import { profileOf } from "./profile.ts";

// Plays as this one from the next climb on. One they don't have yet is bought first.
export async function choose({ id, username }: Viewer, hero: Hero) {
  await db.transaction().execute(async (trx) => {
    const { coins } = await trx
      .selectFrom("users")
      .select("coins")
      .where("id", "=", id)
      .forUpdate()
      .executeTakeFirstOrThrow();
    const has =
      hero === "knight" ||
      (await trx
        .selectFrom("user_heroes")
        .select("hero")
        .where("user_id", "=", id)
        .where("hero", "=", hero)
        .executeTakeFirst());
    const cost = has ? 0 : HEROES[hero].price;
    if (coins < cost) throw new AppError(409, "cannot_afford", "金币不足");
    if (!has) await trx.insertInto("user_heroes").values({ user_id: id, hero }).execute();
    await trx
      .updateTable("users")
      .set({ hero, coins: coins - cost })
      .where("id", "=", id)
      .execute();
  });
  return profileOf({ id, username });
}
