import { MONSTER_IDS } from "../../../shared/cast.ts";
import { db } from "../../platform/db.ts";

// Every monster there is: how many someone has beaten, null when they haven't met it.
export async function bestiary(userId: number) {
  const met = await db
    .selectFrom("user_monsters")
    .select(["monster", "beaten"])
    .where("user_id", "=", userId)
    .execute();
  return MONSTER_IDS.map((monster) => ({
    monster,
    beaten: met.find((one) => one.monster === monster)?.beaten ?? null,
  }));
}
