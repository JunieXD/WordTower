// What the numbers in shared/battle.ts and shared/cast.ts come to, for people who get so many answers
// right:
//   node scripts/balance.ts
import {
  type Answered,
  bless,
  canUseSkill,
  coinsOf,
  costOf,
  EVEN,
  type Fighter,
  fighterOf,
  heroOf,
  type Levels,
  LUCK,
  type Luck,
  luckOf,
  maxHpOf,
  resolve,
  type RunState,
  startOf,
  STRENGTHS,
  type Upgrade,
  useSkill,
} from "../shared/battle.ts";
import {
  type Hero,
  HERO_IDS,
  HEROES,
  type Monster,
  MONSTER_IDS,
  MONSTERS,
} from "../shared/cast.ts";
import { GOAL_IDS, GOALS } from "../shared/goals.ts";
import { LEVEL_COINS, levelOf } from "../shared/level.ts";
import type { Kind } from "../shared/pace.ts";

const { random } = Math;
const RUNS = 600;
const middle = (list: number[], share = 0.5) =>
  [...list].sort((a, b) => a - b)[Math.floor(list.length * share)] ?? 0;

// An answer as people give them: most questions are stories, a fifth of the words are new, the others
// take about half of the time, and now and then all of it.
function answered(right: number, purse: number): Answered {
  const at = random();
  const kind: Kind =
    at < 0.76 ? "context" : at < 0.84 ? "cloze" : at < 0.94 ? "spelling" : "translation";
  const fresh = random() < 0.2;
  const untimed = fresh || kind === "translation";
  return {
    correct: random() < right,
    kind,
    left: untimed ? null : Math.max(0, 0.95 * random() - 0.05),
    fresh,
    revenge: !fresh && random() < 0.12,
    purse,
  };
}

// Uses the skill as soon as it helps.
function ready(state: RunState, fighter: Fighter) {
  const whole = state.hero !== "berserker" || state.hp < 0.75 * maxHpOf(fighter, state);
  return canUseSkill(state) && whole ? useSkill(state, fighter) : state;
}
const rested = (state: RunState, fighter: Fighter) => {
  const [first] = state.offer?.choices ?? [];
  return first ? bless(state, fighter, first) : state;
};

const died = new Map<Monster, number>();
const met = new Map<Monster, number>();

function climb(right: number, hero: Hero, fighter: Fighter, luck: Luck) {
  let state = startOf(hero, fighter, luck);
  let questions = 0;
  let coins = 0;
  while (state.hp > 0 && questions < 3000) {
    questions++;
    state = ready(rested(state, fighter), fighter);
    const { enemy, floor } = state;
    const { after, events } = resolve(state, answered(right, coins), fighter, luck);
    coins += coinsOf(events);
    state = after;
    if (state.floor > floor || state.hp === 0) met.set(enemy, (met.get(enemy) ?? 0) + 1);
    if (state.hp === 0) died.set(enemy, (died.get(enemy) ?? 0) + 1);
  }
  return { floor: state.floor, questions, coins };
}

function show(title: string, hero: Hero, fighter: Fighter, luck: () => Luck = () => LUCK) {
  console.log(title);
  for (const right of [0.6, 0.7, 0.8, 0.9, 0.95]) {
    const runs = Array.from({ length: RUNS }, () => climb(right, hero, fighter, luck()));
    const floors = runs.map((run) => run.floor);
    const questions = runs.map((run) => run.questions);
    console.log(
      `  答对 ${right * 100}%：${middle(floors)} 层（${middle(floors, 0.1)} 到 ${middle(floors, 0.9)}），${middle(questions)} 题（最长的 5% 超过 ${middle(questions, 0.95)}），${middle(runs.map((run) => run.coins))} 金币`,
    );
  }
}

const alike = (steps: number): Levels => ({
  hp: steps,
  attack: steps,
  crit: Math.min(steps, STRENGTHS.crit.most),
});
for (const steps of [0, 10, 20, 40])
  show(`骑士，各升 ${steps} 次`, "knight", fighterOf(alike(steps)));
let days = 0;
show("每日挑战", heroOf("2026-12-25"), EVEN, () =>
  luckOf(new Date(++days * 86_400_000).toISOString().slice(0, 10)),
);

console.log(
  "各个角色（平均层数、题数、金币；答对 60%、80%、95%，各升 10 次，最后是 80% 升 40 次）",
);
for (const hero of HERO_IDS) {
  const line = [
    [0.6, 10],
    [0.8, 10],
    [0.95, 10],
    [0.8, 40],
  ].map(([right = 0, steps = 0]) => {
    const runs = Array.from({ length: RUNS }, () =>
      climb(right, hero, fighterOf(alike(steps)), LUCK),
    );
    const mean = (of: (run: (typeof runs)[number]) => number) =>
      runs.reduce((sum, run) => sum + of(run), 0) / runs.length;
    return `${mean((run) => run.floor).toFixed(1)} 层 ${mean((run) => run.questions).toFixed(0)} 题 ${mean((run) => run.coins).toFixed(0)} 金币`;
  });
  console.log(`  ${HEROES[hero].name}：${line.join("；")}`);
}

died.clear();
met.clear();
for (let n = 0; n < 3 * RUNS; n++) climb(0.8, "knight", fighterOf(alike(10)), LUCK);
console.log("遇到各种怪物时倒下的占多少（骑士，各升 10 次，答对 80%）");
console.log(
  `  ${MONSTER_IDS.map((id) => `${MONSTERS[id].name} ${Math.round((100 * (died.get(id) ?? 0)) / (met.get(id) ?? 1))}%`).join("，")}`,
);

const worth = (levels: Levels) => {
  const { maxHp, attack, crit } = fighterOf(levels);
  return Math.log(maxHp * attack * (1 + crit / 100));
};

// Someone who answers so many a day, reaches the goals of the day, saves half of what they earn for
// the next hero, and buys what helps most for its price with the rest.
function career(right: number, aDay: number, all: number) {
  const levels: Levels = { hp: 0, attack: 0, crit: 0 };
  const gain = (stat: Upgrade) =>
    levels[stat] < STRENGTHS[stat].most
      ? (worth({ ...levels, [stat]: levels[stat] + 1 }) - worth(levels)) / costOf(levels[stat])
      : 0;
  const heroes: Hero[] = ["knight"];
  let [coins, saved, exp, best] = [0, 0, 0, 1];
  const earn = (amount: number) => {
    const next = HERO_IDS[heroes.length];
    const share = next && amount > 0 ? amount / 2 : 0;
    saved += share;
    coins += amount - share;
    if (next && saved >= HEROES[next].price) {
      saved -= HEROES[next].price;
      heroes.push(next);
    }
  };
  let state = startOf("knight", fighterOf(levels), LUCK);
  for (let n = 0; n < aDay * all; n++) {
    if (n % aDay === 0) for (const goal of GOAL_IDS) earn(aDay >= 30 ? GOALS[goal].coins : 0);
    const fighter = fighterOf(levels);
    state = ready(rested(state, fighter), fighter);
    const answer = answered(right, 20);
    const { after, events } = resolve(state, answer, fighter, LUCK);
    state = after;
    earn(coinsOf(events));
    if (answer.correct) {
      const { level } = levelOf(exp);
      exp += 11;
      earn((levelOf(exp).level - level) * LEVEL_COINS);
    }
    best = Math.max(best, state.floor);
    for (;;) {
      const [stat = "hp"] = (["hp", "attack", "crit"] as const)
        .map((s) => s)
        .sort((a, b) => gain(b) - gain(a));
      if (coins < costOf(levels[stat])) break;
      coins -= costOf(levels[stat]);
      levels[stat]++;
    }
    if (state.hp === 0)
      state = startOf(heroes[n % heroes.length] ?? "knight", fighterOf(levels), LUCK);
  }
  const steps = levels.hp + levels.attack + levels.crit;
  return { best, level: levelOf(exp).level, steps, heroes: heroes.length };
}
console.log("长期（最高层、等级、一共升了几次、有几个角色）");
for (const [right, aDay] of [
  [0.7, 30],
  [0.8, 40],
  [0.9, 40],
  [0.9, 120],
] as const) {
  const line = [1, 3, 7, 30, 90].map((all) => {
    const people = Array.from({ length: 20 }, () => career(right, aDay, all));
    const of = (key: "best" | "level" | "steps" | "heroes") =>
      middle(people.map((one) => one[key]));
    return `${all} 天 ${of("best")} 层 ${of("level")} 级 ${of("steps")} 次 ${of("heroes")} 个`;
  });
  console.log(`  答对 ${right * 100}%，每天 ${aDay} 题：${line.join("；")}`);
}
