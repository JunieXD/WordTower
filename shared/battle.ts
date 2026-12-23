import type { QuestionType } from "./question.ts";
import type { BattleEvent } from "./schemas.ts";

// The rules of the fight, for the server, which decides every one, and for the pages, which
// describe them.

export const START = { maxHp: 100, attack: 10, crit: 0 };

// What coins buy.
export const UPGRADE_COST = 100;
export const UPGRADES = { hp: 1, attack: 1, crit: 1 };
export type Upgrade = keyof typeof UPGRADES;

// Fewer words than this and the same ones keep coming.
export const FEWEST_WORDS = 10;

// The daily challenge is the same for everyone, whatever they have bought.
export const DAILY = {
  maxHp: 100,
  attack: 10,
  enemyHp: 30,
  enemyAttack: 10,
  healEvery: 5,
  heal: 50,
};

export type Fighter = { attack: number; maxHp: number; crit: number };
export type RunState = {
  floor: number;
  hp: number;
  enemyHp: number;
  enemyMaxHp: number;
  enemyAttack: number;
};

export function enemyOf(floor: number, daily: boolean, random: () => number) {
  if (daily) return { hp: DAILY.enemyHp, attack: DAILY.enemyAttack };
  return { hp: 10 + Math.floor(floor * random()), attack: 10 + Math.floor(floor * random()) };
}

export function rewardOf(floor: number) {
  return { exp: floor * 10, coins: floor * 5 };
}

export function questionTypeFor(floor: number, random: () => number): QuestionType {
  const others = Math.min(5 + floor * 0.5, 10);
  const roll = random() * 100;
  return roll < others ? "cloze" : roll < others * 2 ? "translation" : "context";
}

export function startOf(fighter: Fighter, daily: boolean, random: () => number): RunState {
  const enemy = enemyOf(1, daily, random);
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
  daily: boolean,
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

  const reward = daily ? { exp: 0, coins: 0 } : rewardOf(before.floor);
  events.push({ type: "enemy_falls", ...reward });
  const floor = before.floor + 1;
  const enemy = enemyOf(floor, daily, random);
  const heals = daily && before.floor % DAILY.healEvery === 0;
  const hp = heals ? Math.min(fighter.maxHp, before.hp + DAILY.heal) : before.hp;
  events.push({ type: "climb", floor, healed: hp - before.hp, hp, enemyHp: enemy.hp });
  return {
    after: { floor, hp, enemyHp: enemy.hp, enemyMaxHp: enemy.hp, enemyAttack: enemy.attack },
    events,
  };
}
