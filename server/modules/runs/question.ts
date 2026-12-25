import { jsonArrayFrom } from "kysely/helpers/postgres";
import type { Kind } from "../../../shared/pace.ts";
import { markedWords, unmarked } from "../../../shared/question.ts";
import type { AskedQuestion, Hint } from "../../../shared/run.ts";
import { Question } from "../../../shared/schemas.ts";
import type { Executor } from "../../platform/db.ts";
import { chunksOf } from "../questions/sentence.ts";

// A question as it is kept, with the words it is about.
export type Kept = Question & {
  id: number;
  words: { id: number; text: string; phonetic: string; meaning: string }[];
};

export async function questionById(executor: Executor, id: number): Promise<Kept> {
  const question = await executor
    .selectFrom("questions as q")
    .select((eb) => [
      "q.type",
      "q.content",
      jsonArrayFrom(
        eb
          .selectFrom("question_words as qw")
          .innerJoin("words as w", "w.id", "qw.word_id")
          .select(["w.id", "w.text", "w.phonetic", "w.meaning"])
          .whereRef("qw.question_id", "=", "q.id")
          .orderBy("w.id"),
      ).as("words"),
    ])
    .where("q.id", "=", id)
    .executeTakeFirstOrThrow();
  return { ...Question.parse(question), id, words: question.words };
}

function shuffled<T>(list: T[]) {
  const items = [...list];
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const [a, b] = [items[i], items[j]];
    if (a !== undefined && b !== undefined) [items[i], items[j]] = [b, a];
  }
  return items;
}

// How it is asked: a translation may be asked for one of its words, to be spelled.
export const kindOf = ({ type }: Kept, spelling: boolean): Kind =>
  type === "translation" && spelling ? "spelling" : type;

// What there is to read before answering.
export function textOf({ type, content }: Kept) {
  switch (type) {
    case "context":
      return unmarked(content.story);
    case "cloze":
      return unmarked(content.text);
    case "translation":
      return unmarked(content.en);
  }
}

// The letters a word is spelled with, each once. Not in the order they come in there, which would
// spell a short word out.
function lettersOf(word: string) {
  const letters = [...new Set(word.toLowerCase())];
  let mixed = letters;
  while (letters.length > 1 && mixed.join("") === letters.join("")) mixed = shuffled(letters);
  return mixed;
}

// The same without the answer. `others` are mixed into a sentence to put together.
export function asked(question: Kept, spelling: boolean, others: string[]): AskedQuestion {
  const { id, words } = question;
  const { text: word = "", phonetic = "" } = words[0] ?? {};
  switch (question.type) {
    case "context": {
      const { story, meaning, distractors } = question.content;
      const options = shuffled([meaning, ...distractors]);
      return { id, type: "context", word, phonetic, story, options };
    }
    case "cloze": {
      const { text } = question.content;
      let n = 0;
      const blanked = text.replace(/\[\[.+?\]\]/g, () => `[[${++n}]]`);
      return { id, type: "cloze", text: blanked, options: shuffled(markedWords(text)) };
    }
    case "translation": {
      const { zh, en } = question.content;
      if (!spelling) {
        const chunks = [...chunksOf(en), ...inPlaceOf(en, others)].map(unmarked);
        return { id, type: "translation", zh, chunks: shuffled(chunks) };
      }
      const [answer = ""] = markedWords(en);
      return {
        id,
        type: "spelling",
        zh,
        text: en.replace(/\[\[.+?\]\]/, "[[1]]"),
        letters: lettersOf(answer),
        length: answer.length,
      };
    }
  }
}

// Other words as they would stand in the sentence where the one it is about does: with its capital
// letter and its full stop, which would tell them from it.
function inPlaceOf(en: string, others: string[]) {
  const mine = en.split(" ").find((token) => token.includes("[[")) ?? "";
  const first = en.startsWith(mine);
  return others.map((other) =>
    mine.replace(/\[\[.+?\]\]/, first ? other.charAt(0).toUpperCase() + other.slice(1) : other),
  );
}

// What the mage's skill gives away: something, but not all.
export function hintFor(question: Kept, spelling: boolean, others: string[]): Hint {
  switch (question.type) {
    case "context":
      return { type: "context", out: question.content.distractors.slice(0, 2) };
    case "cloze":
      return { type: "cloze", first: markedWords(question.content.text)[0] ?? "" };
    case "translation": {
      const { en } = question.content;
      if (!spelling) return { type: "translation", out: inPlaceOf(en, others).slice(0, 2) };
      const [answer = ""] = markedWords(en);
      return { type: "spelling", start: answer.slice(0, Math.ceil(answer.length / 2)) };
    }
  }
}
