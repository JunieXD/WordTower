import type { Stop } from "./limits.ts";
import { markedWords, wordAt } from "./question.ts";
import type { BattleEvent, Given, Question } from "./schemas.ts";

// What the server and the pages tell each other about a run.

// A question as it is asked: nothing in it gives the answer away.
export type AskedQuestion = { id: number } & (
  | { type: "context"; word: string; phonetic: string; story: string; options: string[] }
  // The blanks stand in the text as [[1]] to [[4]].
  | { type: "cloze"; text: string; options: string[] }
  | { type: "translation"; word: string; phonetic: string; zh: string }
);

export type Solution =
  | { type: "context"; word: string; meaning: string; why: string }
  // `words`: the four, each with what the dictionary says.
  | { type: "cloze"; text: string; zh: string; words: { text: string; meaning: string }[] }
  | { type: "translation"; word: string; en: string };

// What there is to say about a question once it is answered.
export function solutionOf(
  question: Question & { words: { text: string; meaning: string }[] },
): Solution {
  const word = question.words[0]?.text ?? "";
  switch (question.type) {
    case "context": {
      const { meaning, why } = question.content;
      return { type: "context", word, meaning, why };
    }
    case "cloze": {
      const words = markedWords(question.content.text).map((marked) => ({
        text: marked,
        meaning: wordAt(question.words, marked)?.meaning ?? "",
      }));
      return { type: "cloze", ...question.content, words };
    }
    case "translation":
      return { type: "translation", word, en: question.content.en };
  }
}

export type RunView = {
  id: number;
  // "2026-12-23" for that day's challenge, null in the tower.
  day: string | null;
  floor: number;
  hp: number;
  maxHp: number;
  attack: number;
  enemyHp: number;
  enemyMaxHp: number;
  enemyAttack: number;
  questionNo: number;
  exp: number;
  coins: number;
  ended: boolean;
  // Ended higher up than any climb before.
  record: boolean;
  // Why there is no question although it hasn't ended.
  stop: Stop | null;
  question: AskedQuestion | null;
};

export type AnswerResult = {
  no: number;
  correct: boolean;
  given: Given;
  solution: Solution;
  events: BattleEvent[];
  run: RunView;
};
