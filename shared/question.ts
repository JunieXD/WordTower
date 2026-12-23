import type { Question } from "./schemas.ts";

export type QuestionType = Question["type"];

export const QUESTION_NAMES: Record<QuestionType, string> = {
  context: "语境猜词",
  cloze: "完形填空",
  translation: "关键词翻译",
};

const MARKED = /\[\[(.+?)\]\]/g;

// What stands in [[ ]], in order.
export function markedWords(text: string) {
  return [...text.matchAll(MARKED)].map(([, word = ""]) => word);
}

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
