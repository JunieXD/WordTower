import type { QuestionType } from "./question.ts";
import type { BattleEvent } from "./schemas.ts";

// The rules of the fight, for the server, which decides every one, and for the pages, which
// describe them. `node scripts/balance.ts` shows what they come to: how high someone gets, and
// after how many questions. A climb should take a newcomer five to ten minutes and nobody more
// than half an hour, however strong they have become.

// How far someone has taken each of their strengths.
export type Levels = { hp: number; attack: number; crit: number };
export type Upgrade = keyof Levels;

// What they start with, what a step adds, and how many steps there are at most.
export const STRENGTHS = {
  hp: { from: 100, step: 10, most: 1000 },
  attack: { from: 10, step: 1, most: 1000 },
  // Chance of a hit that counts double, in percent.
  crit: { from: 5, step: 2, most: 20 },
};

// What the next step costs.
export const costOf = (level: number) => 30 + 15 * level;

// Whether there is enough for another step of anything.
export const canAfford = (levels: Levels, coins: number) =>
  (["hp", "attack", "crit"] as const).some(
    (stat) => levels[stat] < STRENGTHS[stat].most && coins >= costOf(levels[stat]),
  );

export type Fighter = { maxHp: number; attack: number; crit: number };

export function fighterOf(levels: Levels): Fighter {
  const at = (stat: Upgrade) => STRENGTHS[stat].from + STRENGTHS[stat].step * levels[stat];
  return { maxHp: at("hp"), attack: at("attack"), crit: at("crit") };
}

// In the daily challenge everyone is equally strong and nothing is left to luck.
export const EVEN: Fighter = { ...fighterOf({ hp: 0, attack: 0, crit: 0 }), crit: 0 };
export const NO_LUCK = () => 0.5;

// Fewer words than this and the same ones keep coming.
export const FEWEST_WORDS = 10;

export type RunState = {
  floor: number;
  hp: number;
  enemyHp: number;
  enemyMaxHp: number;
  enemyAttack: number;
};

// Its blows grow one power faster than its health. That way strength takes someone higher up
// instead of making the climb longer.
export function enemyAt(floor: number, random: () => number) {
  const about = (n: number) => Math.round(n * (0.85 + 0.3 * random()));
  return { hp: about(13 + 2 * floor), attack: about(8 + 0.8 * floor + 0.14 * floor ** 2) };
}

export const coinsFor = (floor: number) => 4 + floor;

// Every so many floors there is a rest, which gives back this share of all health.
export const REST = { every: 5, share: 0.2 };

// For a right answer: what is learned counts, not how high up.
export const EXP: Record<QuestionType, number> = { context: 10, cloze: 20, translation: 20 };

export function startOf(fighter: Fighter, random: () => number): RunState {
  const enemy = enemyAt(1, random);
  return {
    floor: 1,
    hp: fighter.maxHp,
    enemyHp: enemy.hp,
    enemyMaxHp: enemy.hp,
    enemyAttack: enemy.attack,
  };
}

// The run after an answer, and what happened on the way.
export function resolve(
  before: RunState,
  correct: boolean,
  fighter: Fighter,
  random: () => number,
): { after: RunState; events: BattleEvent[] } {
  if (!correct) {
    const damage = Math.min(before.enemyAttack, before.hp);
    const hp = before.hp - damage;
    const events: BattleEvent[] = [{ type: "hurt", damage, hp }];
    if (hp === 0) events.push({ type: "fall" });
    return { after: { ...before, hp }, events };
  }

  const crit = random() * 100 < fighter.crit;
  const damage = fighter.attack * (crit ? 2 : 1);
  const enemyHp = Math.max(0, before.enemyHp - damage);
  const events: BattleEvent[] = [{ type: "strike", damage, crit, enemyHp }];
  if (enemyHp > 0) return { after: { ...before, enemyHp }, events };

  events.push({ type: "enemy_falls", coins: coinsFor(before.floor) });
  const floor = before.floor + 1;
  const enemy = enemyAt(floor, random);
  const rest = before.floor % REST.every === 0 ? Math.round(fighter.maxHp * REST.share) : 0;
  const hp = Math.min(fighter.maxHp, before.hp + rest);
  events.push({ type: "climb", floor, healed: hp - before.hp, hp, enemyHp: enemy.hp });
  return {
    after: { floor, hp, enemyHp: enemy.hp, enemyMaxHp: enemy.hp, enemyAttack: enemy.attack },
    events,
  };
}
