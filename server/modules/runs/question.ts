import { sql } from "kysely";
import { jsonArrayFrom } from "kysely/helpers/postgres";
import { markedWords } from "../../../shared/question.ts";
import type { AskedQuestion } from "../../../shared/run.ts";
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

// The same without the answer.
export function asked(question: Kept): AskedQuestion {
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
    case "translation":
      return { id, type: "translation", word, phonetic, zh: question.content.zh };
  }
}
