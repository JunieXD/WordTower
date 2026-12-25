import {
  type Blessing,
  BLESSING_IDS,
  BLESSINGS,
  GIFTS,
  GUARDS,
  type Hero,
  HERO_IDS,
  HEROES,
  type Monster,
  MONSTER_IDS,
  MONSTERS,
  POWERS,
  SKILLS,
  TRAITS,
} from "./cast.ts";
import type { Kind } from "./pace.ts";
import { seeded } from "./random.ts";
import type { BattleEvent, Bonus, Fight } from "./schemas.ts";

// The rules of the fight, for the server, which decides every one, and for the pages, which
// describe them; who takes part is in cast.ts. `node scripts/balance.ts` shows what the numbers come
// to: how high someone gets, and after how many questions. A climb should take a newcomer five to ten
// minutes and nobody more than half an hour, however strong they have become.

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

// Fewer words than this and the same ones keep coming.
export const FEWEST_WORDS = 10;

// What is left to chance: whether a hit counts double, and what there is on a floor. `alone`: in the
// tower, where nobody else has to have the same.
export type Luck = { hit: () => number; floor: (floor: number) => () => number; alone: boolean };
export const LUCK: Luck = { hit: Math.random, floor: () => Math.random, alone: true };

// In the daily challenge everyone is equally strong, plays the same hero and meets the same enemies.
export const EVEN: Fighter = { ...fighterOf({ hp: 0, attack: 0, crit: 0 }), crit: 0 };
export const luckOf = (day: string): Luck => ({
  hit: () => 1,
  floor: (floor) => seeded(`${day} ${floor}`),
  alone: false,
});
// The king is good for coins, of which there is no contest.
const TAKE_TURNS = HERO_IDS.filter((hero) => hero !== "king");
export const heroOf = (day: string): Hero =>
  TAKE_TURNS[Math.floor(Date.parse(day) / 86_400_000) % TAKE_TURNS.length] ?? "knight";

export type RunState = Fight & {
  floor: number;
  hp: number;
  enemyHp: number;
  enemyMaxHp: number;
  enemyAttack: number;
};

// Every so many floors someone stands guard, and behind them there is a rest: it gives back this share
// of all health, and a blessing to choose.
const REST = { every: 5, share: 0.2, choices: 3 };
export const isGuarded = (floor: number) => floor % REST.every === 0;
const RARE = 0.08;

// What a blessing someone has is worth, in percent.
const gift = ({ blessings }: Fight, blessing: Blessing) =>
  blessings.includes(blessing) ? GIFTS[blessing] : 0;

// Who is on a floor: never the same twice in a row, now and then a chest with teeth.
function monsterFor(floor: number, random: () => number, last: Monster | null): Monster {
  if (isGuarded(floor)) return GUARDS[(floor / REST.every - 1) % GUARDS.length] ?? "mask";
  if (random() < RARE && floor >= (MONSTERS.mimic.from ?? 0) && last !== "mimic") return "mimic";
  const others = MONSTER_IDS.filter((id) => {
    const { from } = MONSTERS[id];
    return from !== null && from <= floor && id !== "mimic" && id !== last;
  });
  return others[Math.floor(random() * others.length)] ?? "slime";
}

// Its blows grow one power faster than its health. That way strength takes someone higher up
// instead of making the climb longer.
export function enemyAt(floor: number, random: () => number, last: Monster | null = null) {
  const enemy = monsterFor(floor, random, last);
  const { hp, attack } = MONSTERS[enemy];
  const about = (n: number) => Math.round(n * (0.85 + 0.3 * random()));
  return {
    enemy,
    hp: about(hp * (20 + 3.4 * floor)),
    attack: about(attack * (9 + 0.9 * floor + 0.17 * floor ** 2)),
  };
}

const enemyState = ({ enemy, hp, attack }: ReturnType<typeof enemyAt>) => ({
  enemy,
  enemyHp: hp,
  enemyMaxHp: hp,
  enemyAttack: attack,
  turns: 0,
  shield: enemy === "mask" ? POWERS.mask : 0,
  risen: false,
  stolen: 0,
  struck: false,
});

export function startOf(hero: Hero, fighter: Fighter, luck: Luck): RunState {
  return {
    floor: 1,
    hp: fighter.maxHp,
    ...enemyState(enemyAt(1, luck.floor(1))),
    hero,
    combo: 0,
    energy: 0,
    skill: false,
    blessings: [],
    offer: null,
    poison: 0,
  };
}

export const maxHpOf = (fighter: Fighter, state: Fight) =>
  Math.round(fighter.maxHp * (1 + gift(state, "body") / 100));

export const coinsFor = (floor: number) => 4 + floor;
// For the first of a kind that someone beats.
export const FIRST_COINS = 10;

// How long there is, where the enemy and the blessings change it.
export const limitOf = (state: Fight, time: number | null) =>
  time === null
    ? null
    : Math.round(
        (time * (1 + gift(state, "calm") / 100)) / (state.enemy === "eye" ? POWERS.eye : 1),
      );

// What is added to the damage, in percent.
export const FAST = 60;
export const UNTIMED = 30;
export const COMBO = { step: 10, most: 50 };
export const HARD = 50;
export const REVENGE = 50;
// Taken off a blow for a word met for the first time, which nobody can be expected to know.
export const GENTLE = 50;

export function comboBonus(state: Fight) {
  const step = COMBO.step + gift(state, "chain");
  const most = state.hero === "samurai" ? TRAITS.samurai : COMBO.most;
  return Math.min(state.combo * step, (most * step) / COMBO.step);
}

// For a right answer: what is learned counts, not how high up.
export const EXP: Record<Kind, number> = { context: 10, cloze: 20, translation: 20, spelling: 20 };

export type Answered = {
  correct: boolean;
  kind: Kind;
  // How much of the time was left, from 1 to 0; null when there was no limit.
  left: number | null;
  // Whether they were asked about the word for the first time, or were wrong about it the last time.
  fresh: boolean;
  revenge: boolean;
  // Coins that can be stolen.
  purse: number;
};

function bonusesFor(state: RunState, { kind, left, revenge }: Answered, maxHp: number): Bonus[] {
  const { hero } = state;
  const hard = kind !== "context";
  const focused = hero === "ranger" && state.skill;
  const fast = focused ? 1 : left;
  const all: Bonus[] = [
    fast === null
      ? { why: "untimed", percent: UNTIMED }
      : {
          why: "fast",
          percent: FAST * fast * (hero === "ranger" ? 1 + TRAITS.ranger / 100 : 1),
        },
    { why: "combo", percent: comboBonus(state) },
    { why: "hard", percent: hard ? HARD : 0 },
    { why: "revenge", percent: revenge ? REVENGE + gift(state, "revenge") : 0 },
    {
      why: "trait",
      percent:
        hero === "berserker"
          ? TRAITS.berserker * (1 - state.hp / maxHp)
          : hero === "mage" && hard
            ? TRAITS.mage
            : 0,
    },
    { why: "blade", percent: gift(state, "blade") },
  ];
  return all
    .map(({ why, percent }) => ({ why, percent: Math.round(percent) }))
    .filter(({ percent }) => percent > 0);
}

// The run after an answer, and what happened on the way.
export function resolve(
  before: RunState,
  answer: Answered,
  fighter: Fighter,
  luck: Luck,
): { after: RunState; events: BattleEvent[] } {
  const events: BattleEvent[] = [];
  // Whoever goes on without choosing a blessing does without.
  const state: RunState = { ...before, offer: null, turns: before.turns + 1 };
  const maxHp = maxHpOf(fighter, state);
  const heal = (amount: number) => {
    const healed = Math.min(Math.round(amount), maxHp - state.hp);
    if (healed <= 0) return;
    state.hp += healed;
    events.push({ type: "heal", amount: healed, hp: state.hp });
  };
  // Whatever isn't a blow leaves someone alive.
  const harm = (by: "poison" | "fireball" | "shadow", amount: number) => {
    const damage = Math.min(Math.max(1, Math.round(amount)), state.hp - 1);
    if (damage <= 0) return;
    state.hp -= damage;
    events.push({ type: "harm", by, damage, hp: state.hp });
  };

  if (state.poison > 0) {
    state.poison--;
    harm("poison", (maxHp * POWERS.mushroom.share) / 100);
  }
  if (answer.correct) {
    if (state.enemy === "worm" && answer.left === 0 && !(state.hero === "ranger" && state.skill))
      harm("fireball", (state.enemyAttack * POWERS.worm) / 100);
    strike(state, answer, fighter, maxHp, luck, events);
    heal((maxHp * gift(state, "drain")) / 100);
    if (answer.fresh) heal((maxHp * gift(state, "wisdom")) / 100);
    state.combo++;
    state.energy = Math.min(state.energy + 1, skillCost(state));
  } else {
    blow(state, answer, events);
    state.combo = 0;
  }
  // These two are for the question that was asked.
  if (state.hero === "ranger" || state.hero === "mage") state.skill = false;
  if (state.hp === 0) {
    events.push({ type: "fall" });
    return { after: state, events };
  }

  if (state.enemyHp > 0) {
    if (state.enemy === "shadow" && state.turns % POWERS.shadow.every === 0)
      harm("shadow", (state.enemyAttack * POWERS.shadow.share) / 100);
    return { after: state, events };
  }
  return { after: climb(state, maxHp, luck, events), events };
}

function strike(
  state: RunState,
  answer: Answered,
  fighter: Fighter,
  maxHp: number,
  luck: Luck,
  events: BattleEvent[],
) {
  const bonuses = bonusesFor(state, answer, maxHp);
  const more = bonuses.reduce((sum, { percent }) => sum + percent, 0) / 100;
  const crit = luck.hit() * 100 < fighter.crit + gift(state, "sight");
  const skill = state.hero === "samurai" && state.skill;
  const damage = Math.max(
    1,
    Math.round(
      fighter.attack *
        (1 + more) *
        (crit ? 2 : 1) *
        (skill ? SKILLS.samurai : 1) *
        (state.shield > 0 ? 0.5 : 1),
    ),
  );
  if (skill) state.skill = false;
  if (state.shield > 0) state.shield--;
  state.enemyHp = Math.max(0, state.enemyHp - damage);
  events.push({
    type: "strike",
    damage,
    crit,
    ...(skill && { skill }),
    bonuses,
    enemyHp: state.enemyHp,
  });
  if (state.enemyHp > 0) return;

  if (state.enemy === "skeleton" && !state.risen) {
    state.risen = true;
    state.enemyHp = Math.ceil((state.enemyMaxHp * POWERS.skeleton) / 100);
    events.push({ type: "enemy_rises", enemyHp: state.enemyHp });
    return;
  }
  const bounty = state.hero === "king" && state.skill;
  const extra =
    (state.hero === "king" ? TRAITS.king : 0) + gift(state, "fortune") + (bounty ? 100 : 0);
  if (bounty) state.skill = false;
  events.push({
    type: "enemy_falls",
    coins: Math.round(coinsFor(state.floor) * MONSTERS[state.enemy].coins * (1 + extra / 100)),
    back: state.stolen,
  });
}

// What a wrong answer brings.
function blow(state: RunState, { purse, fresh }: Answered, events: BattleEvent[]) {
  const guarded = state.hero === "knight" && state.skill;
  if (guarded) state.skill = false;
  const rage = state.enemy === "goblin" ? 1 + (POWERS.goblin / 100) * (state.turns - 1) : 1;
  const armour =
    (state.hero === "knight" ? 1 - TRAITS.knight / 100 : 1) *
    (guarded ? 1 - SKILLS.knight / 100 : 1) *
    (fresh ? 1 - GENTLE / 100 : 1) *
    (1 - gift(state, "wall") / 100) *
    (state.struck ? 1 : 1 - gift(state, "shelter") / 100);
  state.struck = true;
  const damage = Math.min(state.hp, Math.max(1, Math.round(state.enemyAttack * rage * armour)));
  state.hp -= damage;
  events.push({
    type: "hurt",
    damage,
    ...(guarded && { guarded }),
    ...(fresh && { fresh }),
    hp: state.hp,
  });
  if (state.hp === 0) return;

  if (state.enemy === "bat") {
    const amount = Math.min(
      Math.round((state.enemyMaxHp * POWERS.bat) / 100),
      state.enemyMaxHp - state.enemyHp,
    );
    state.enemyHp += amount;
    if (amount > 0) events.push({ type: "enemy_heals", amount, enemyHp: state.enemyHp });
  }
  if (state.enemy === "mushroom") {
    state.poison = POWERS.mushroom.questions;
    events.push({ type: "poisoned" });
  }
  if (state.enemy === "rat") {
    const taken = Math.min(purse, coinsFor(state.floor));
    state.stolen += taken;
    if (taken > 0) events.push({ type: "stolen", taken });
  }
}

function climb(state: RunState, maxHp: number, luck: Luck, events: BattleEvent[]): RunState {
  const floor = state.floor + 1;
  const random = luck.floor(floor);
  const next = enemyAt(floor, random, state.enemy);
  const rest = isGuarded(state.floor);
  const hp = Math.min(maxHp, state.hp + (rest ? Math.round(maxHp * REST.share) : 0));
  events.push({
    type: "climb",
    floor,
    healed: hp - state.hp,
    hp,
    enemy: next.enemy,
    enemyHp: next.hp,
  });
  return {
    ...state,
    floor,
    hp,
    ...enemyState(next),
    offer: rest
      ? { choices: choicesFrom(state, random, luck.alone), changes: 0, potion: false }
      : null,
  };
}

// The skill, and the rest behind a guard.

export const skillCost = (state: Fight) =>
  Math.max(2, HEROES[state.hero].skill.cost - gift(state, "charge"));

export const isSealed = ({ enemy }: Fight) => enemy === "necromancer";

export const canUseSkill = (state: Fight) =>
  !state.skill && !state.offer && !isSealed(state) && state.energy >= skillCost(state);

export function useSkill(before: RunState, fighter: Fighter): RunState {
  const state = { ...before, energy: 0 };
  if (state.hero !== "berserker") return { ...state, skill: true };
  const maxHp = maxHpOf(fighter, state);
  return { ...state, hp: Math.min(maxHp, state.hp + Math.round((maxHp * SKILLS.berserker) / 100)) };
}

export function choicesFrom({ blessings }: Fight, random: () => number, alone: boolean) {
  const left = BLESSING_IDS.filter(
    (id) => (alone || !BLESSINGS[id].alone) && (id === "spring" || !blessings.includes(id)),
  );
  return Array.from({ length: REST.choices }, () => left.splice(random() * left.length, 1)).flat();
}

export function bless(before: RunState, fighter: Fighter, blessing: Blessing): RunState {
  const state = { ...before, blessings: [...before.blessings, blessing], offer: null };
  const maxHp = maxHpOf(fighter, state);
  const gained =
    blessing === "body"
      ? maxHp - maxHpOf(fighter, before)
      : blessing === "spring"
        ? Math.round((maxHp * GIFTS.spring) / 100)
        : 0;
  return { ...state, hp: Math.min(maxHp, state.hp + gained) };
}

// What coins can buy at a rest, in the tower: three others to choose from, dearer each time, and once
// some health.
export const POTION = 40;
export const potionCost = (floor: number) => 20 + 2 * floor;
export const changeCost = (floor: number, changes: number) => (10 + floor) * (changes + 1);
export const drink = (state: RunState, fighter: Fighter) => {
  const maxHp = maxHpOf(fighter, state);
  return Math.min(maxHp, state.hp + Math.round((maxHp * POTION) / 100));
};

export const coinsOf = (events: BattleEvent[]) =>
  events.reduce(
    (sum, event) =>
      sum +
      ("coins" in event ? event.coins : 0) +
      (event.type === "enemy_falls" ? event.back : 0) -
      (event.type === "stolen" ? event.taken : 0),
    0,
  );
