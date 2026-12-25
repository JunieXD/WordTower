import { sql } from "kysely";
import { jsonArrayFrom } from "kysely/helpers/postgres";
import type { Kind } from "../../../shared/pace.ts";
import { markedWords, unmarked } from "../../../shared/question.ts";
import type { AskedQuestion, Hint } from "../../../shared/run.ts";
import { Question } from "../../../shared/schemas.ts";
import type { Executor } from "../../platform/db.ts";

export type AskedWord = {
  id: number;
  text: string;
  phonetic: string;
  meaning: string;
  forms: string[];
};
// A question as it is kept, with the words it is about.
export type Kept = Question & { id: number; words: AskedWord[] };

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
          .select((w) => [
            "w.id",
            "w.text",
            "w.phonetic",
            "w.meaning",
            w
              .selectFrom("word_forms as f")
              .select(({ fn }) =>
                fn.coalesce(fn.jsonAgg("f.form"), sql<string[]>`'[]'`).as("forms"),
              )
              .whereRef("f.word_id", "=", "w.id")
              .as("forms"),
          ])
          .whereRef("qw.question_id", "=", "q.id")
          .orderBy("w.id"),
      ).as("words"),
    ])
    .where("q.id", "=", id)
    .executeTakeFirstOrThrow();
  return {
    ...Question.parse(question),
    id,
    words: question.words.map((word) => ({ ...word, forms: word.forms ?? [] })),
  };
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

// The same without the answer.
export function asked(question: Kept, spelling: boolean): AskedQuestion {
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
      if (!spelling) return { id, type: "translation", word, phonetic, zh };
      const [answer = ""] = markedWords(en);
      return {
        id,
        type: "spelling",
        zh,
        text: en.replace(/\[\[.+?\]\]/, "[[1]]"),
        first: answer.charAt(0),
        length: answer.length,
      };
    }
  }
}

// Words of a sentence around the one it is about that a hint shows.
const AROUND = 2;

// What the mage's skill gives away: something, but not all.
export function hintFor(question: Kept, spelling: boolean): Hint {
  switch (question.type) {
    case "context":
      return { type: "context", out: question.content.distractors.slice(0, 2) };
    case "cloze":
      return { type: "cloze", first: markedWords(question.content.text)[0] ?? "" };
    case "translation": {
      const { en } = question.content;
      const [answer = ""] = markedWords(en);
      if (spelling)
        return { type: "spelling", letters: answer.slice(0, Math.ceil(answer.length / 2)) };
      const [before = "", after = ""] = en.split(/\[\[.+?\]\]/);
      const near = [
        ...before.split(" ").filter(Boolean).slice(-AROUND),
        answer,
        ...after.split(" ").filter(Boolean).slice(0, AROUND),
      ];
      return { type: "translation", part: near.join(" ") };
    }
  }
}
