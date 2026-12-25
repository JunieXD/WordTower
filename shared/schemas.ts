import { z } from "zod";
import { BLESSING_IDS, HERO_IDS, MONSTER_IDS } from "./cast.ts";
import { GOAL_IDS } from "./goals.ts";

// What comes from outside the code, out of the database or from a browser, is checked against
// these. The pages use only their types, which keeps the checking out of what a phone downloads.

// The three kinds of questions, as they are kept. The word a question is about, in whatever form it
// takes there, stands in [[ ]].
export const ContextGuess = z.object({
  story: z.string(),
  meaning: z.string(),
  distractors: z.array(z.string()).length(3),
  why: z.string(),
});
export const Cloze = z.object({ text: z.string(), zh: z.string() });
export const Translation = z.object({ zh: z.string(), en: z.string() });
export type ContextGuess = z.infer<typeof ContextGuess>;
export type Cloze = z.infer<typeof Cloze>;
export type Translation = z.infer<typeof Translation>;

export const Question = z.discriminatedUnion("type", [
  z.object({ type: z.literal("context"), content: ContextGuess }),
  z.object({ type: z.literal("cloze"), content: Cloze }),
  z.object({ type: z.literal("translation"), content: Translation }),
]);
export type Question = z.infer<typeof Question>;

export const Answer = z.discriminatedUnion("type", [
  z.object({ type: z.literal("context"), choice: z.string().max(50) }),
  z.object({ type: z.literal("cloze"), words: z.array(z.string().max(100)).length(4) }),
  z.object({ type: z.literal("translation"), text: z.string().trim().min(1).max(300) }),
  z.object({ type: z.literal("spelling"), text: z.string().trim().min(1).max(40) }),
]);
export type Answer = z.infer<typeof Answer>;

// An answer as it is kept: a translation with its marking.
export const Given = z.discriminatedUnion("type", [
  z.object({ type: z.literal("context"), choice: z.string() }),
  z.object({ type: z.literal("cloze"), words: z.array(z.string()) }),
  z.object({
    type: z.literal("translation"),
    text: z.string(),
    score: z.number(),
    // Why it was wrong, when that was plain without the model.
    fault: z.string().optional(),
    // What the model has to say about it otherwise, and the sentence put right.
    comment: z.string().optional(),
    better: z.string().optional(),
    // Whether the word itself was used right, for when someone else writes the same.
    wordRight: z.boolean().optional(),
  }),
  z.object({ type: z.literal("spelling"), text: z.string() }),
]);
export type Given = z.infer<typeof Given>;

const Hero = z.enum(HERO_IDS);
const Monster = z.enum(MONSTER_IDS);
const Blessing = z.enum(BLESSING_IDS);

// How a fight stands, besides what the runs have columns for (battle.ts says what it all does).
export const Fight = z.object({
  hero: Hero.default("knight"),
  enemy: Monster.default("slime"),
  // Right answers in a row, and those since the skill was last used.
  combo: z.number().default(0),
  energy: z.number().default(0),
  // Used, and still to have its effect.
  skill: z.boolean().default(false),
  blessings: z.array(Blessing).default([]),
  // After a guard: what there is to choose from, how often that was changed for coins, and whether
  // the potion was bought.
  offer: z
    .object({ choices: z.array(Blessing), changes: z.number(), potion: z.boolean() })
    .nullable()
    .default(null),
  // Of the enemy: answers since it came, blows it still wards off, whether it rose again, what it
  // has stolen, and whether it has struck.
  turns: z.number().default(0),
  shield: z.number().default(0),
  risen: z.boolean().default(false),
  stolen: z.number().default(0),
  struck: z.boolean().default(false),
  // Questions the poison still works for.
  poison: z.number().default(0),
});
export type Fight = z.infer<typeof Fight>;

// Why a blow did more damage, and by how much, in percent.
const Bonus = z.object({
  why: z.enum(["fast", "untimed", "combo", "hard", "revenge", "trait", "blade"]),
  percent: z.number(),
});
export type Bonus = z.infer<typeof Bonus>;

// What an answer did, in the order it is shown.
export const BattleEvent = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("strike"),
    damage: z.number(),
    crit: z.boolean(),
    // With the skill.
    skill: z.boolean().optional(),
    bonuses: z.array(Bonus).default([]),
    enemyHp: z.number(),
  }),
  // It isn't over: it rose again, or got some of its health back.
  z.object({ type: z.literal("enemy_rises"), enemyHp: z.number() }),
  z.object({ type: z.literal("enemy_heals"), amount: z.number(), enemyHp: z.number() }),
  // `back`: what it had stolen. `first`: of its kind for this person.
  z.object({
    type: z.literal("enemy_falls"),
    coins: z.number(),
    back: z.number().default(0),
    first: z.boolean().optional(),
  }),
  z.object({
    type: z.literal("climb"),
    floor: z.number(),
    healed: z.number(),
    hp: z.number(),
    enemy: Monster.default("slime"),
    enemyHp: z.number(),
  }),
  // `guarded`: less than it would have been, by the knight's skill.
  z.object({
    type: z.literal("hurt"),
    damage: z.number(),
    guarded: z.boolean().optional(),
    hp: z.number(),
  }),
  // Hurt by something else than a blow, which never kills.
  z.object({
    type: z.literal("harm"),
    by: z.enum(["poison", "fireball", "shadow"]),
    damage: z.number(),
    hp: z.number(),
  }),
  z.object({ type: z.literal("poisoned") }),
  z.object({ type: z.literal("stolen"), taken: z.number() }),
  z.object({ type: z.literal("heal"), amount: z.number(), hp: z.number() }),
  z.object({ type: z.literal("fall") }),
  z.object({ type: z.literal("level_up"), level: z.number(), coins: z.number() }),
  z.object({ type: z.literal("goal"), goal: z.enum(GOAL_IDS), coins: z.number() }),
]);
export type BattleEvent = z.infer<typeof BattleEvent>;
