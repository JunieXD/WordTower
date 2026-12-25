import type { Stop } from "./limits.ts";
import { markedWords, wordAt } from "./question.ts";
import type { BattleEvent, Fight, Given, Question } from "./schemas.ts";

// What the server and the pages tell each other about a run.

// A question as it is asked: nothing in it gives the answer away.
export type AskedQuestion = { id: number } & (
  | { type: "context"; word: string; phonetic: string; story: string; options: string[] }
  // The blanks stand in the text as [[1]] to [[4]].
  | { type: "cloze"; text: string; options: string[] }
  | { type: "translation"; word: string; phonetic: string; zh: string }
  // One word is left out of the sentence, where [[1]] stands: its first letter, and how many it has.
  | { type: "spelling"; zh: string; text: string; first: string; length: number }
);

export type Hint =
  // Two that are wrong.
  | { type: "context"; out: string[] }
  // The word in the first blank.
  | { type: "cloze"; first: string }
  | { type: "spelling"; letters: string }
  // A few words of the sentence.
  | { type: "translation"; part: string };

type Solution =
  | { type: "context"; word: string; meaning: string; why: string }
  // `words`: the four, each with what the dictionary says.
  | { type: "cloze"; text: string; zh: string; words: { text: string; meaning: string }[] }
  | { type: "translation"; word: string; meaning: string; en: string };

// What there is to say about a question once it is answered.
export function solutionOf(
  question: Question & { words: { text: string; meaning: string }[] },
): Solution {
  const { text: word = "", meaning: senses = "" } = question.words[0] ?? {};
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
      return { type: "translation", word, meaning: senses, en: question.content.en };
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
  fight: Fight;
  enemyHp: number;
  enemyMaxHp: number;
  enemyAttack: number;
  questionNo: number;
  exp: number;
  coins: number;
  // All the coins they have.
  purse: number;
  ended: boolean;
  // Ended higher up than any climb before.
  record: boolean;
  // Why there is no question although it hasn't ended.
  stop: Stop | null;
  question: AskedQuestion | null;
  // How long there is for it, in milliseconds, or null; whether it is about something new; and
  // whether they were wrong about it the last time.
  limit: number | null;
  fresh: boolean;
  revenge: boolean;
  hint: Hint | null;
};

export type AnswerResult = {
  no: number;
  correct: boolean;
  given: Given;
  solution: Solution;
  events: BattleEvent[];
  run: RunView;
};
