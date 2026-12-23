import { z } from "zod";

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
]);
export type Given = z.infer<typeof Given>;

// What an answer did, in the order it is shown.
export const BattleEvent = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("strike"),
    damage: z.number(),
    crit: z.boolean(),
    enemyHp: z.number(),
  }),
  z.object({ type: z.literal("enemy_falls"), coins: z.number() }),
  z.object({
    type: z.literal("climb"),
    floor: z.number(),
    healed: z.number(),
    hp: z.number(),
    enemyHp: z.number(),
  }),
  z.object({ type: z.literal("hurt"), damage: z.number(), hp: z.number() }),
  z.object({ type: z.literal("fall") }),
  z.object({ type: z.literal("level_up"), level: z.number(), coins: z.number() }),
]);
export type BattleEvent = z.infer<typeof BattleEvent>;
