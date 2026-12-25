import { describe, expect, test } from "vitest";
import {
  type Answered,
  bless,
  canUseSkill,
  choicesFrom,
  coinsFor,
  coinsOf,
  costOf,
  enemyAt,
  EVEN,
  type Fighter,
  fighterOf,
  heroOf,
  limitOf,
  type Luck,
  luckOf,
  maxHpOf,
  resolve,
  type RunState,
  skillCost,
  startOf,
  useSkill,
} from "./battle.ts";
import { BLESSING_IDS, type Hero, HERO_IDS, type Monster, MONSTER_IDS, MONSTERS } from "./cast.ts";
import { reached } from "./goals.ts";
import { timeFor, timeLeft } from "./pace.ts";
import { seeded } from "./random.ts";
import type { BattleEvent } from "./schemas.ts";

const fighter = { attack: 10, maxHp: 100, crit: 0 };
const luck: Luck = { hit: () => 0.5, floor: () => () => 0.5, alone: true };
const state: RunState = {
  hero: "ranger",
  enemy: "slime",
  floor: 3,
  hp: 50,
  enemyHp: 10,
  enemyMaxHp: 40,
  enemyAttack: 12,
  combo: 0,
  energy: 0,
  skill: false,
  blessings: [],
  offer: null,
  turns: 0,
  shield: 0,
  risen: false,
  stolen: 0,
  struck: false,
  poison: 0,
};
// Right, at the last moment and with nothing special about it: the damage is the attack.
const plain: Answered = {
  correct: true,
  kind: "context",
  left: 0,
  fresh: false,
  revenge: false,
  purse: 100,
};
const wrong = { ...plain, correct: false };

const play = (before: Partial<RunState>, answer: Partial<Answered> = {}, who: Fighter = fighter) =>
  resolve({ ...state, ...before }, { ...plain, ...answer }, who, luck);
const damage = (before: Partial<RunState>, answer: Partial<Answered> = {}, who = fighter) => {
  const strike = play({ enemyHp: 500, ...before }, answer, who).events.find(
    (event) => event.type === "strike",
  );
  return strike?.type === "strike" ? strike.damage : 0;
};
const types = (events: BattleEvent[]) => events.map(({ type }) => type);

describe("an answer", () => {
  test("that is right wounds the enemy, and the last one brings coins and the next floor", () => {
    expect(play({ enemyHp: 25 })).toMatchObject({
      after: { floor: 3, enemyHp: 15, combo: 1, energy: 1, turns: 1 },
      events: [{ type: "strike", damage: 10, crit: false, bonuses: [], enemyHp: 15 }],
    });
    const { after, events } = play({});
    expect(types(events)).toEqual(["strike", "enemy_falls", "climb"]);
    expect(coinsOf(events)).toBe(coinsFor(3));
    expect(after).toMatchObject({ floor: 4, hp: 50, turns: 0, offer: null });
    expect(after.enemyHp).toBe(after.enemyMaxHp);
    expect(after.enemy).not.toBe("slime");
  });

  test("that is wrong hurts, no more than there is, and ends the row", () => {
    expect(play({ combo: 4 }, wrong).after).toMatchObject({ hp: 38, combo: 0 });
    const { after, events } = play({ hp: 5 }, wrong);
    expect(after.hp).toBe(0);
    expect(events).toEqual([{ type: "hurt", damage: 5, hp: 0 }, { type: "fall" }]);
  });
});

describe("damage", () => {
  test("is more the faster, never less for being slow, and the time doesn't count for new words", () => {
    expect([1, 0.5, 0].map((left) => damage({ hero: "king" }, { left }))).toEqual([16, 13, 10]);
    expect(damage({ hero: "king" }, { left: null })).toBe(13);
    expect(damage({}, { left: 1 })).toBe(19);
  });
  test("grows with right answers in a row, up to a point, which is higher for the samurai", () => {
    expect([0, 1, 5, 9].map((combo) => damage({ combo }))).toEqual([10, 11, 15, 15]);
    expect(damage({ combo: 9, hero: "samurai" })).toBe(19);
    expect(damage({ combo: 9, blessings: ["chain"] })).toBe(18);
  });
  test("is more for harder questions, and for a word that went wrong the last time", () => {
    expect(damage({}, { kind: "spelling" })).toBe(15);
    expect(damage({ hero: "mage" }, { kind: "cloze" })).toBe(20);
    expect(damage({}, { revenge: true })).toBe(15);
    expect(damage({ blessings: ["revenge"] }, { revenge: true })).toBe(20);
  });
  test("is double for a critical hit", () => {
    expect(damage({}, {}, { ...fighter, crit: 60 })).toBe(20);
    expect(damage({ blessings: ["sight"] }, {}, { ...fighter, crit: 40 })).toBe(20);
  });
  test("is more for the berserker the less health is left", () => {
    expect([100, 50, 1].map((hp) => damage({ hero: "berserker", hp }))).toEqual([10, 14, 18]);
  });
});

describe("monsters", () => {
  test("a rat steals coins, no more than there are, and gives them back", () => {
    const { after, events } = play({ enemy: "rat", enemyHp: 30 }, { ...wrong, purse: 4 });
    expect(events.at(-1)).toEqual({ type: "stolen", taken: 4 });
    expect(coinsOf(events)).toBe(-4);
    expect(coinsOf(resolve({ ...after, enemyHp: 1 }, plain, fighter, luck).events)).toBe(
      coinsFor(3) + 4,
    );
  });
  test("a goblin hits harder with every question", () => {
    expect(play({ enemy: "goblin", turns: 5 }, wrong).after.hp).toBe(50 - 18);
  });
  test("a mushroom's poison lasts three questions, and never kills", () => {
    let { after } = play({ enemy: "mushroom", enemyHp: 500 }, wrong);
    const health = [after.hp];
    for (let i = 0; i < 4; i++) {
      ({ after } = resolve(after, plain, fighter, luck));
      health.push(after.hp);
    }
    expect(health).toEqual([38, 35, 32, 29, 29]);
    expect(play({ hp: 1, poison: 2, enemyHp: 500 }).after.hp).toBe(1);
  });
  test("a bat drinks, a skeleton rises again once", () => {
    expect(play({ enemy: "bat", enemyHp: 20 }, wrong).after.enemyHp).toBe(32);
    expect(play({ enemy: "bat", enemyHp: 38 }, wrong).after.enemyHp).toBe(40);
    const { after } = play({ enemy: "skeleton" });
    expect(after).toMatchObject({ floor: 3, enemyHp: 12, risen: true });
    expect(resolve({ ...after, enemyHp: 1 }, plain, fighter, luck).after.floor).toBe(4);
  });
  test("a worm hurts whoever takes too long, but not who needn't hurry", () => {
    const worm = { enemy: "worm" as const, enemyHp: 500 };
    expect(play(worm).after.hp).toBe(44);
    expect(play(worm, { left: 0.1 }).after.hp).toBe(50);
    expect(play(worm, { left: null }).after.hp).toBe(50);
    expect(play({ ...worm, skill: true }).after.hp).toBe(50);
  });
  test("the guards ward off two blows, seal the skill, and strike every third question", () => {
    const { after } = play({ enemy: "mask", enemyHp: 500, shield: 2 });
    expect(after).toMatchObject({ enemyHp: 495, shield: 1 });
    expect(canUseSkill({ ...state, enemy: "necromancer", energy: 9 })).toBe(false);
    const shadow = { enemy: "shadow" as const, enemyHp: 500 };
    expect([0, 1, 2].map((turns) => play({ ...shadow, turns }).after.hp)).toEqual([50, 50, 45]);
  });
  test("an eye makes the time run twice as fast", () => {
    expect(limitOf({ ...state, enemy: "eye" }, 10_000)).toBe(5000);
    expect(limitOf({ ...state, blessings: ["calm"] }, 10_000)).toBe(15_000);
    expect(limitOf(state, null)).toBe(null);
  });
  test("a chest brings three times the coins", () => {
    expect(coinsOf(play({ enemy: "mimic" }).events)).toBe(3 * coinsFor(3));
  });

  test("come each from its own floor on, never twice in a row, and every fifth is guarded", () => {
    const random = seeded("monsters");
    let last: Monster | null = null;
    const seen = new Set<Monster>();
    for (let n = 0; n < 4000; n++) {
      const floor = 1 + (n % 20);
      const { enemy }: { enemy: Monster } = enemyAt(floor, random, last);
      expect(enemy).not.toBe(last);
      const { from } = MONSTERS[enemy];
      expect(from === null).toBe(floor % 5 === 0);
      expect(from ?? 0).toBeLessThanOrEqual(floor);
      seen.add(enemy);
      last = enemy;
    }
    expect(seen.size).toBe(MONSTER_IDS.length);
  });
});

const ready = (hero: Hero, more: Partial<RunState> = {}) =>
  useSkill({ ...state, hero, energy: 9, enemyHp: 500, ...more }, fighter);

describe("a skill", () => {
  test("needs its energy, and uses it up", () => {
    const { cost } = { cost: skillCost({ ...state, hero: "samurai" }) };
    expect(canUseSkill({ ...state, hero: "samurai", energy: cost - 1 })).toBe(false);
    expect(canUseSkill({ ...state, hero: "samurai", energy: cost })).toBe(true);
    expect(ready("samurai")).toMatchObject({ energy: 0, skill: true });
    expect(canUseSkill({ ...ready("samurai"), energy: 9 })).toBe(false);
    expect(skillCost({ ...state, hero: "samurai", blessings: ["charge"] })).toBe(cost - 1);
  });
  test("of the knight halves the next blow", () => {
    const { after } = resolve(ready("knight"), wrong, fighter, luck);
    // A tenth less he takes anyway.
    expect(after).toMatchObject({ hp: 50 - 5, skill: false });
    expect(resolve(after, wrong, fighter, luck).after.hp).toBe(45 - 11);
  });
  test("of the samurai waits for a right answer", () => {
    const { after } = resolve(ready("samurai"), wrong, fighter, luck);
    expect(after.skill).toBe(true);
    const hit = resolve(after, plain, fighter, luck);
    expect(hit.events[0]).toMatchObject({ damage: 30, skill: true });
    expect(hit.after.skill).toBe(false);
  });
  test("of the ranger stops the time for one question", () => {
    const { after, events } = resolve(ready("ranger"), plain, fighter, luck);
    expect(events[0]).toMatchObject({ damage: 19 });
    expect(after.skill).toBe(false);
  });
  test("of the king doubles the coins for this enemy", () => {
    const { events } = resolve(ready("king", { enemyHp: 1 }), plain, fighter, luck);
    expect(coinsOf(events)).toBe(Math.round(coinsFor(3) * 2.4));
  });
  test("of the berserker heals at once", () => {
    expect(ready("berserker")).toMatchObject({ hp: 65, skill: false, energy: 0 });
    expect(ready("berserker", { hp: 95 }).hp).toBe(100);
  });
});

describe("a rest", () => {
  const { after, events } = play({ floor: 5, enemy: "mask" });

  test("comes after a guard: some health, and three blessings to choose from", () => {
    expect(events.at(-1)).toMatchObject({ type: "climb", floor: 6, healed: 20, hp: 70 });
    expect(new Set(after.offer?.choices).size).toBe(3);
    expect(play({ floor: 5, enemy: "mask", hp: 95 }).after.hp).toBe(100);
    expect(play({ floor: 4 }).after.offer).toBe(null);
  });
  test("goes by when it isn't used", () => {
    expect(resolve(after, wrong, fighter, luck).after.offer).toBe(null);
  });
  test("gives what was chosen", () => {
    const body = bless(after, fighter, "body");
    expect(body).toMatchObject({ hp: 90, blessings: ["body"], offer: null });
    expect(maxHpOf(fighter, body)).toBe(120);
    expect(bless(after, fighter, "spring").hp).toBe(100);
    expect(play({ blessings: ["wall"] }, wrong).after.hp).toBe(40);
    expect(play({ blessings: ["shelter"] }, wrong).after.hp).toBe(44);
    expect(play({ blessings: ["shelter"], struck: true }, wrong).after.hp).toBe(38);
    expect(play({ blessings: ["drain"], enemyHp: 500 }).after.hp).toBe(51);
    expect(play({ blessings: ["wisdom"], enemyHp: 500 }, { fresh: true }).after.hp).toBe(54);
  });
  test("offers nothing twice but the spring, and in the daily challenge nothing of luck", () => {
    const all = { ...state, blessings: [...BLESSING_IDS] };
    expect(choicesFrom(all, Math.random, true)).toEqual(["spring"]);
    const daily = Array.from({ length: 50 }, () => choicesFrom(state, Math.random, false)).flat();
    expect(daily).not.toContain("sight");
    expect(daily).not.toContain("fortune");
  });
});

// Everything a climb of that day comes upon.
const climb = (day: string) => {
  const same = luckOf(day);
  let run = startOf(heroOf(day), EVEN, same);
  const met: string[] = [run.enemy];
  for (let n = 0; n < 60 && run.hp > 0; n++) {
    ({ after: run } = resolve({ ...run, hp: 100 }, { ...plain, left: 1 }, EVEN, same));
    met.push(run.enemy, ...(run.offer?.choices ?? []));
  }
  return met.join(" ");
};

describe("the daily challenge", () => {
  test("is the same for everyone, and another one each day", () => {
    expect(climb("2026-12-25")).toBe(climb("2026-12-25"));
    expect(climb("2026-12-25")).not.toBe(climb("2026-12-26"));
  });
  test("is played by each hero in turn, but for the king", () => {
    const days = Array.from({ length: 10 }, (_, i) => heroOf(`2026-12-${20 + i}`));
    expect(new Set(days).size).toBe(HERO_IDS.length - 1);
    expect(days).not.toContain("king");
  });
});

test("a blow for a new word is half of one", () => {
  const [blow, gentle] = [false, true].map((fresh) =>
    play({ enemyAttack: 40 }, { correct: false, fresh }).events.find(({ type }) => type === "hurt"),
  );
  if (blow?.type !== "hurt") throw new Error("Not hurt");
  expect(gentle).toMatchObject({ damage: blow.damage / 2, fresh: true });
});

test("there is time to read, more for more words, and none is counted for what is new", () => {
  const story = "Two words. ".repeat(20);
  const known = timeFor("context", story, false);
  expect(known).toBe(5000 + 40 * 450);
  expect(timeFor("context", story, true)).toBe(null);
  expect(timeLeft(known, (known ?? 0) / 4)).toBe(0.75);
  expect(timeLeft(known, 1e9)).toBe(0);
});

test("a goal is reached once", () => {
  const day = { correct: 19, reviewed: 3, combo: 7 };
  expect(reached(day, { correct: 20, reviewed: 4, combo: 8 })).toEqual(["correct", "combo"]);
  expect(reached({ ...day, correct: 20 }, { ...day, correct: 21 })).toEqual([]);
});

test("each step of a strength costs more than the last", () => {
  expect([0, 1, 2, 10].map(costOf)).toEqual([30, 45, 60, 180]);
  expect(fighterOf({ hp: 3, attack: 2, crit: 20 })).toEqual({ maxHp: 130, attack: 12, crit: 45 });
});

// The middle one of many climbs, in questions.
function questions(right: number, hero: Hero, who: Fighter) {
  const random = seeded(`${right} ${hero}`);
  const some: Luck = { hit: random, floor: () => random, alone: true };
  const counts = Array.from({ length: 300 }, () => {
    let run = startOf(hero, who, some);
    let n = 0;
    for (; run.hp > 0 && n < 1000; n++) {
      const [blessing] = run.offer?.choices ?? [];
      if (blessing) run = bless(run, who, blessing);
      if (canUseSkill(run)) run = useSkill(run, who);
      const answer = { ...plain, correct: random() < right, left: random() };
      ({ after: run } = resolve(run, answer, who, some));
    }
    return n;
  });
  return counts.sort((a, b) => a - b)[150] ?? 0;
}

// How long climbs take is what the numbers are for (scripts/balance.ts).
describe.each(HERO_IDS)("a climb as %s", (hero) => {
  const weak = fighterOf({ hp: 0, attack: 0, crit: 0 });
  const grown = fighterOf({ hp: 40, attack: 40, crit: 20 });

  test("takes a newcomer some twenty to forty questions", () => {
    expect(questions(0.6, hero, weak)).toBeGreaterThan(12);
    expect(questions(0.8, hero, weak)).toBeLessThan(45);
  });
  test("doesn't take much longer for someone much stronger, nor for the best", () => {
    expect(questions(0.8, hero, grown)).toBeLessThan(85);
    expect(questions(0.95, hero, grown)).toBeLessThan(200);
  });
});
