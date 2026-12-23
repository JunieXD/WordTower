// What the numbers in shared/battle.ts come to, for people who get so many answers right:
//   node scripts/balance.ts
import {
  coinsFor,
  costOf,
  EVEN,
  type Fighter,
  fighterOf,
  type Levels,
  NO_LUCK,
  resolve,
  startOf,
  STRENGTHS,
  type Upgrade,
} from "../shared/battle.ts";
import { LEVEL_COINS, levelOf } from "../shared/level.ts";

const { random } = Math;
const RUNS = 3000;
const middle = (list: number[], share = 0.5) =>
  [...list].sort((a, b) => a - b)[Math.floor(list.length * share)] ?? 0;

function climb(right: number, fighter: Fighter, luck: () => number) {
  let state = startOf(fighter, luck);
  let questions = 0;
  let coins = 0;
  while (state.hp > 0) {
    questions++;
    const { floor } = state;
    ({ after: state } = resolve(state, random() < right, fighter, luck));
    if (state.floor > floor) coins += coinsFor(floor);
  }
  return { floor: state.floor, questions, coins };
}

function show(title: string, fighter: Fighter, luck = random) {
  console.log(title);
  for (const right of [0.6, 0.7, 0.8, 0.9, 0.95]) {
    const runs = Array.from({ length: RUNS }, () => climb(right, fighter, luck));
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
for (const steps of [0, 10, 20, 40]) show(`各升 ${steps} 次`, fighterOf(alike(steps)));
show("每日挑战", EVEN, NO_LUCK);

const worth = (levels: Levels) => {
  const { maxHp, attack, crit } = fighterOf(levels);
  return Math.log(maxHp * attack * (1 + crit / 100));
};

// Someone who answers so many a day and always buys what helps most for its price.
function career(right: number, aDay: number, days: number) {
  const levels: Levels = { hp: 0, attack: 0, crit: 0 };
  const gain = (stat: Upgrade) =>
    levels[stat] < STRENGTHS[stat].most
      ? (worth({ ...levels, [stat]: levels[stat] + 1 }) - worth(levels)) / costOf(levels[stat])
      : 0;
  let [coins, exp, best] = [0, 0, 1];
  let state = startOf(fighterOf(levels), random);
  for (let n = 0; n < aDay * days; n++) {
    const { floor } = state;
    const answered = random() < right;
    ({ after: state } = resolve(state, answered, fighterOf(levels), random));
    if (state.floor > floor) coins += coinsFor(floor);
    if (answered) {
      const { level } = levelOf(exp);
      exp += 10;
      coins += (levelOf(exp).level - level) * LEVEL_COINS;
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
    if (state.hp === 0) state = startOf(fighterOf(levels), random);
  }
  return { best, level: levelOf(exp).level, steps: levels.hp + levels.attack + levels.crit };
}
console.log("长期（最高层、等级、一共升了几次）");
for (const [right, aDay] of [
  [0.7, 30],
  [0.8, 40],
  [0.9, 40],
  [0.9, 120],
] as const) {
  const line = [1, 7, 30, 90, 180].map((days) => {
    const all = Array.from({ length: 20 }, () => career(right, aDay, days));
    const of = (key: "best" | "level" | "steps") => middle(all.map((one) => one[key]));
    return `${days} 天 ${of("best")} 层 ${of("level")} 级 ${of("steps")} 次`;
  });
  console.log(`  答对 ${right * 100}%，每天 ${aDay} 题：${line.join("；")}`);
}
