import type { Stop } from "./limits.ts";
import { markedWords, wordAt } from "./question.ts";
import type { Answer, BattleEvent, Fight, Question } from "./schemas.ts";

// What the server and the pages tell each other about a run.

// A question as it is asked: nothing in it gives the answer away.
export type AskedQuestion = { id: number } & (
  | { type: "context"; word: string; phonetic: string; story: string; options: string[] }
  // The blanks stand in the text as [[1]] to [[4]].
  | { type: "cloze"; text: string; options: string[] }
  // What the sentence is made of, in disorder, and among it some that don't belong.
  | { type: "translation"; zh: string; chunks: string[] }
  // One word is left out of the sentence, where [[1]] stands: how many letters it has, and which
  // they are, each once and in disorder.
  | { type: "spelling"; zh: string; text: string; letters: string[]; length: number }
);

export type Hint =
  // Two that are wrong.
  | { type: "context" | "translation"; out: string[] }
  // The word in the first blank.
  | { type: "cloze"; first: string }
  | { type: "spelling"; start: string };

type SolvedWord = { id: number; text: string; phonetic: string };
type Solution =
  | { type: "context"; word: SolvedWord; meaning: string; why: string }
  // `words`: the four, each with what the dictionary says.
  | { type: "cloze"; text: string; zh: string; words: { text: string; meaning: string }[] }
  | { type: "translation"; word: SolvedWord; meaning: string; en: string };

// What there is to say about a question once it is answered.
export function solutionOf(
  question: Question & { words: (SolvedWord & { meaning: string })[] },
): Solution {
  const { id = 0, text = "", phonetic = "", meaning: senses = "" } = question.words[0] ?? {};
  const word = { id, text, phonetic };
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
  given: Answer;
  solution: Solution;
  events: BattleEvent[];
  run: RunView;
};
