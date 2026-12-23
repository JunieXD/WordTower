import { describe, expect, test } from "vitest";
import { DAILY, enemyOf, questionTypeFor, resolve, START } from "./battle.ts";

const always = (value: number) => () => value;
const fighter = { attack: 10, maxHp: 100, crit: 0 };
const state = { floor: 3, hp: 50, enemyHp: 10, enemyMaxHp: 12, enemyAttack: 12 };

// The daily challenge after a right answer that finishes the enemy.
const at = (floor: number, hp: number) =>
  resolve({ ...state, floor, hp }, true, fighter, true, always(0)).after;

describe("resolve", () => {
  test("a right answer that doesn't finish the enemy only wounds it", () => {
    const { after, events } = resolve(
      { ...state, enemyHp: 25 },
      true,
      fighter,
      false,
      always(0.99),
    );
    expect(after).toEqual({ ...state, enemyHp: 15 });
    expect(events).toEqual([{ type: "strike", damage: 10, crit: false, enemyHp: 15 }]);
  });

  test("the one that does brings the reward and the next floor", () => {
    const { after, events } = resolve(state, true, fighter, false, always(0.5));
    expect(events.map((event) => event.type)).toEqual(["strike", "enemy_falls", "climb"]);
    expect(events[1]).toEqual({ type: "enemy_falls", exp: 30, coins: 15 });
    expect(after).toEqual({ floor: 4, hp: 50, enemyHp: 12, enemyMaxHp: 12, enemyAttack: 12 });
  });

  test("a critical hit does twice the damage", () => {
    const sure = { ...fighter, crit: 100 };
    const { events } = resolve({ ...state, enemyHp: 30 }, true, sure, false, always(0.5));
    expect(events[0]).toEqual({ type: "strike", damage: 20, crit: true, enemyHp: 10 });
  });

  test("never critical without having bought any", () => {
    const { events } = resolve(state, true, { ...fighter, crit: START.crit }, false, always(0));
    expect(events[0]).toMatchObject({ crit: false });
  });

  test("a wrong answer hurts, and no more than there is", () => {
    expect(resolve(state, false, fighter, false, always(0)).after.hp).toBe(38);
    const { after, events } = resolve({ ...state, hp: 5 }, false, fighter, false, always(0));
    expect(after.hp).toBe(0);
    expect(events).toEqual([{ type: "hurt", damage: 5, hp: 0 }, { type: "fall" }]);
  });

  test("the daily challenge heals after every fifth floor, up to the full", () => {
    expect(at(5, 30)).toMatchObject({ floor: 6, hp: 80, enemyHp: DAILY.enemyHp });
    expect(at(5, 90).hp).toBe(100);
    expect(at(4, 30).hp).toBe(30);
  });

  test("the daily challenge earns nothing", () => {
    const { events } = resolve(state, true, fighter, true, always(0));
    expect(events[1]).toEqual({ type: "enemy_falls", exp: 0, coins: 0 });
  });
});

test("enemies grow with the floors", () => {
  expect(enemyOf(1, false, always(0.999))).toEqual({ hp: 10, attack: 10 });
  expect(enemyOf(20, false, always(0.999))).toEqual({ hp: 29, attack: 29 });
  expect(enemyOf(20, true, always(0.999))).toEqual({ hp: 30, attack: 10 });
});

const share = (floor: number, type: string) =>
  Array.from({ length: 1000 }, (_, i) => questionTypeFor(floor, always(i / 1000))).filter(
    (t) => t === type,
  ).length / 1000;

test("mostly stories, and never more than a fifth of the other two", () => {
  expect(share(1, "context")).toBeCloseTo(0.89);
  expect(share(100, "cloze")).toBeCloseTo(0.1);
  expect(share(100, "translation")).toBeCloseTo(0.1);
});
