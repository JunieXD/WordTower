import type { Question } from "./schemas.ts";

export type QuestionType = Question["type"];

export const QUESTION_NAMES: Record<QuestionType, string> = {
  context: "语境猜词",
  cloze: "完形填空",
  translation: "句子翻译",
};

const MARKED = /\[\[(.+?)\]\]/g;

// What stands in [[ ]], in order.
export function markedWords(text: string) {
  return [...text.matchAll(MARKED)].map(([, word = ""]) => word);
}

// Which of a cloze's words one marked in its text is; there it may begin a sentence.
export const wordAt = <T extends { text: string }>(words: T[], marked: string) =>
  words.find(({ text }) => text.toLowerCase() === marked.toLowerCase());

// The text in pieces, the marked ones flagged, for showing them apart.
export function pieces(text: string) {
  return text
    .split(/(\[\[.+?\]\])/)
    .filter((piece) => piece !== "")
    .map((piece) =>
      piece.startsWith("[[")
        ? { text: piece.slice(2, -2), marked: true }
        : { text: piece, marked: false },
    );
}

export function unmarked(text: string) {
  return text.replace(MARKED, "$1");
}

// Which words of a sentence are in the right one too, and in that order: as many as can be.
export function inOrder(mine: string[], right: string[]) {
  // Of the words from `i` on, how many are among the right ones from `j` on.
  const counts = new Map<string, number>();
  const from = (i: number, j: number) => counts.get(`${i} ${j}`) ?? 0;
  for (let i = mine.length - 1; i >= 0; i--)
    for (let j = right.length - 1; j >= 0; j--)
      counts.set(
        `${i} ${j}`,
        mine[i] === right[j] ? 1 + from(i + 1, j + 1) : Math.max(from(i + 1, j), from(i, j + 1)),
      );
  let j = 0;
  return mine.map((word, i) => {
    while (word !== right[j] && from(i, j + 1) > from(i + 1, j)) j++;
    if (word !== right[j]) return false;
    j++;
    return true;
  });
}
