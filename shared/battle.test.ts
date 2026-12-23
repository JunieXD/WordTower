import { describe, expect, test } from "vitest";
import {
  coinsFor,
  costOf,
  enemyAt,
  EVEN,
  type Fighter,
  fighterOf,
  NO_LUCK,
  resolve,
  startOf,
} from "./battle.ts";

const always = (value: number) => () => value;
const fighter = { attack: 10, maxHp: 100, crit: 0 };
const state = { floor: 3, hp: 50, enemyHp: 10, enemyMaxHp: 19, enemyAttack: 12 };

// The health after finishing the enemy of a floor.
const at = (floor: number, hp: number) =>
  resolve({ ...state, floor, hp }, true, fighter, NO_LUCK).after.hp;

describe("resolve", () => {
  test("a right answer that doesn't finish the enemy only wounds it", () => {
    const { after, events } = resolve({ ...state, enemyHp: 25 }, true, fighter, NO_LUCK);
    expect(after).toEqual({ ...state, enemyHp: 15 });
    expect(events).toEqual([{ type: "strike", damage: 10, crit: false, enemyHp: 15 }]);
  });

  test("the one that does brings coins and the next floor", () => {
    const { after, events } = resolve(state, true, fighter, NO_LUCK);
    const enemy = enemyAt(4, NO_LUCK);
    expect(events).toEqual([
      { type: "strike", damage: 10, crit: false, enemyHp: 0 },
      { type: "enemy_falls", coins: coinsFor(3) },
      { type: "climb", floor: 4, healed: 0, hp: 50, enemyHp: enemy.hp },
    ]);
    expect(after).toEqual({
      floor: 4,
      hp: 50,
      enemyHp: enemy.hp,
      enemyMaxHp: enemy.hp,
      enemyAttack: enemy.attack,
    });
  });

  test("a critical hit does twice the damage", () => {
    const sure = { ...fighter, crit: 100 };
    const { events } = resolve({ ...state, enemyHp: 30 }, true, sure, NO_LUCK);
    expect(events[0]).toEqual({ type: "strike", damage: 20, crit: true, enemyHp: 10 });
  });

  test("a wrong answer hurts, and no more than there is", () => {
    expect(resolve(state, false, fighter, NO_LUCK).after.hp).toBe(38);
    const { after, events } = resolve({ ...state, hp: 5 }, false, fighter, NO_LUCK);
    expect(after.hp).toBe(0);
    expect(events).toEqual([{ type: "hurt", damage: 5, hp: 0 }, { type: "fall" }]);
  });

  test("every fifth floor gives back a fifth of all health, up to the full", () => {
    expect(at(5, 30)).toBe(50);
    expect(at(10, 95)).toBe(100);
    expect(at(4, 30)).toBe(30);
  });
});

test("the daily challenge has the same enemies for everyone, and no lucky hits", () => {
  expect(enemyAt(7, NO_LUCK)).toEqual(enemyAt(7, NO_LUCK));
  expect(EVEN).toEqual({ maxHp: 100, attack: 10, crit: 0 });
  expect(resolve(state, true, EVEN, always(0)).events[0]).toMatchObject({ crit: false });
});

test("each step of a strength costs more than the last", () => {
  expect([0, 1, 2, 10].map(costOf)).toEqual([30, 45, 60, 180]);
  expect(fighterOf({ hp: 3, attack: 2, crit: 20 })).toEqual({ maxHp: 130, attack: 12, crit: 45 });
});

// The middle one of many climbs, in questions.
function questions(right: number, who: Fighter) {
  let seed = 20261224;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const counts = Array.from({ length: 400 }, () => {
    let run = startOf(who, random);
    let n = 0;
    for (; run.hp > 0; n++) ({ after: run } = resolve(run, random() < right, who, random));
    return n;
  });
  return counts.sort((a, b) => a - b)[200] ?? 0;
}

// How long climbs take is what the numbers are for (scripts/balance.ts).
describe("a climb", () => {
  const grown = fighterOf({ hp: 40, attack: 40, crit: 20 });

  test("takes a newcomer some twenty to forty questions", () => {
    expect(questions(0.6, fighterOf({ hp: 0, attack: 0, crit: 0 }))).toBeGreaterThan(15);
    expect(questions(0.8, fighterOf({ hp: 0, attack: 0, crit: 0 }))).toBeLessThan(45);
  });
  test("doesn't take much longer for someone much stronger, nor for the best", () => {
    expect(questions(0.8, grown)).toBeLessThan(65);
    expect(questions(0.95, grown)).toBeLessThan(120);
  });
});
