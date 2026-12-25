// How long there is for a question. Being fast adds to the damage and being slow costs nothing, but
// for one monster: time is for those who know a word already, to know it at once. Whoever meets it for
// the first time has to work it out from the story, and gets as long as they like; so does whoever
// writes a sentence.

const LIMITS = {
  // Milliseconds for the question, and for each word there is to read.
  context: { base: 5000, word: 450 },
  cloze: { base: 15_000, word: 600 },
  spelling: { base: 12_000, word: 400 },
};

export type Kind = keyof typeof LIMITS | "translation";

const wordsIn = (text: string) => text.match(/[\p{L}\p{N}'’-]+/gu)?.length ?? 0;

// For reading this, in milliseconds; null for as long as it takes.
export function timeFor(kind: Kind, text: string, fresh: boolean): number | null {
  if (kind === "translation" || fresh) return null;
  const { base, word } = LIMITS[kind];
  return base + word * wordsIn(text);
}

// How much of the time was left, from 1 to 0; null when nobody counted.
export const timeLeft = (limit: number | null, ms: number | undefined) =>
  limit === null || ms === undefined ? null : Math.max(0, 1 - ms / limit);
