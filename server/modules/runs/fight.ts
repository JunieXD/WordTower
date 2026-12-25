import { type Selectable, sql } from "kysely";
import type { Runs } from "../../../db/types.ts";
import {
  EVEN,
  type Fighter,
  fighterOf,
  FIRST_COINS,
  type Levels,
  LUCK,
  luckOf,
  type RunState,
} from "../../../shared/battle.ts";
import type { Monster } from "../../../shared/cast.ts";
import { type BattleEvent, Fight } from "../../../shared/schemas.ts";
import type { Executor } from "../../platform/db.ts";
import type { Kept } from "./question.ts";

// A fight between the database, where some of it has columns of its own, and shared/battle.ts.

export type Run = Selectable<Runs>;

export const stateOf = (run: Run): RunState => ({
  ...Fight.parse(run.fight),
  floor: run.floor,
  hp: run.hp,
  enemyHp: run.enemy_hp,
  enemyMaxHp: run.enemy_max_hp,
  enemyAttack: run.enemy_attack,
});

export function columnsOf(state: RunState) {
  const { floor, hp, enemyHp, enemyMaxHp, enemyAttack, ...fight } = state;
  return {
    floor,
    hp,
    enemy_hp: enemyHp,
    enemy_max_hp: enemyMaxHp,
    enemy_attack: enemyAttack,
    fight: JSON.stringify(fight),
  };
}

// In the daily challenge everyone is alike and has the same luck.
export const fighterIn = (day: string | null, levels: Levels): Fighter =>
  day === null ? fighterOf(levels) : EVEN;
export const luckIn = (day: string | null) => (day === null ? LUCK : luckOf(day));

export type Facts = { fresh: boolean; revenge: boolean };

// Whether someone is asked about something for the first time, or was wrong about it the last time.
// Neither counts in the daily challenge, which is the same for all.
export async function factsOf(
  executor: Executor,
  userId: number,
  day: string | null,
  { type, words }: Kept,
): Promise<Facts> {
  if (day !== null) return { fresh: false, revenge: false };
  const ids = words.map(({ id }) => id);
  const { rows } = await sql<{ met: number; wrong: boolean | null }>`SELECT
    (SELECT count(*) FROM user_words
      WHERE user_id = ${userId} AND word_id = ANY (${ids}::int[])) AS met,
    (SELECT NOT a.correct FROM answers a
      WHERE a.user_id = ${userId} AND a.question_id IN (
        SELECT question_id FROM question_words WHERE word_id = ${ids[0]} AND type <> 'cloze')
      ORDER BY a.answered_at DESC LIMIT 1) AS wrong`.execute(executor);
  const { met = 0, wrong = null } = rows[0] ?? {};
  return { fresh: met < ids.length, revenge: type !== "cloze" && wrong === true };
}

// Keeps which monsters someone has met and beaten; the first of its kind brings more coins.
export async function meet(trx: Executor, userId: number, monster: Monster) {
  await trx
    .insertInto("user_monsters")
    .values({ user_id: userId, monster })
    .onConflict((oc) => oc.doNothing())
    .execute();
}
export async function beat(
  trx: Executor,
  userId: number,
  monster: Monster,
  events: BattleEvent[],
): Promise<BattleEvent[]> {
  if (!events.some(({ type }) => type === "enemy_falls")) return events;
  const { beaten } = await trx
    .insertInto("user_monsters")
    .values({ user_id: userId, monster, beaten: 1 })
    .onConflict((oc) =>
      oc
        .columns(["user_id", "monster"])
        .doUpdateSet((eb) => ({ beaten: eb("user_monsters.beaten", "+", 1) })),
    )
    .returning("beaten")
    .executeTakeFirstOrThrow();
  if (beaten > 1) return events;
  return events.map((event) =>
    event.type === "enemy_falls"
      ? { ...event, coins: event.coins + FIRST_COINS, first: true }
      : event,
  );
}
