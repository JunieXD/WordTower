import type { Recall } from "./service.ts";

// How likely someone is to know a word they haven't been asked about, by how common it is and by how
// they did with others when they met them: item response theory, as in the vocabulary tests that adapt
// to whoever takes them. The numbers are assumptions until there are answers enough to fit them to:
// scripts/memory.ts holds them against what people knew, scripts/simulate.ts shows what they lead to.

// A word they met for the first time, by its place by frequency, and how that went.
export type Sight = { rank: number; how: Recall["how"] };

// What a word counts as that is too rare to have a place.
export const RAREST = 40_000;

// At someone's level they know every other word, of those twice as common four in five, and of those
// twice as rare one in five.
const STEEPNESS = 2.2;
const knownAt = (rank: number, level: number) => 1 / (1 + (rank / level) ** STEEPNESS);

// How often each answer comes from those who know the word, and from those who don't: they work out
// every other one from the story, and now and then press before they can have read it. What comes
// with a hint tells nothing.
const CHANCES = {
  wrong: [0.03, 0.5],
  partly: [1, 1],
  right: [0.58, 0.46],
  known: [0.39, 0.04],
} as const;

function given({ rank, how }: Sight, level: number) {
  const known = knownAt(rank, level);
  const [ifKnown, ifNot] = CHANCES[how];
  const chance = known * ifKnown + (1 - known) * ifNot;
  return { chance, knew: (known * ifKnown) / chance };
}

// All the levels there are, each a tenth above the one before; a beginner's until answers say more.
const LEVELS = Array.from({ length: 61 }, (_, i) => 100 * Math.exp(i / 10));
const BEGINNER = 1000;

// New words are those of which they know one in five: that is where most is to be learned while six
// in ten answers are still right.
const NEW = 0.2;
const BEYOND = (1 / NEW - 1) ** (1 / STEEPNESS);

export function levelFrom(sights: Sight[]) {
  const weights = LEVELS.map((level) =>
    sights.reduce(
      (weight, sight) => weight * given(sight, level).chance,
      Math.exp(-(Math.log(level / BEGINNER) ** 2) / 2),
    ),
  );
  const all = weights.reduce((sum, weight) => sum + weight, 0);
  const mean = (of: (level: number) => number) =>
    LEVELS.reduce((sum, level, i) => sum + of(level) * (weights[i] ?? 0), 0) / all;
  return {
    // Where new words should come from, as a place by frequency.
    reach: Math.exp(mean(Math.log)) * BEYOND,
    // How likely they are to get a word right that they haven't met.
    right: (rank: number) => mean((level) => 1 - given({ rank, how: "wrong" }, level).chance),
    // Whether they knew a word before they met it, now that they have answered.
    knew: (sight: Sight) => mean((level) => given(sight, level).knew),
  };
}
