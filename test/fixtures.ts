import { db } from "../server/platform/db.ts";
import { ok, visitor } from "./client.ts";

const letters = (n: number) =>
  String.fromCharCode(97 + (Math.floor(n / 26) % 26), 97 + (n % 26)).repeat(2);

// Words that mean nothing, `count` of them: "tagabab", "tagacac"…
export const wordsOf = (tag: string, count: number) =>
  Array.from({ length: count }, (_, i) => `${tag}${letters(i)}`);

// Puts words into the dictionary, each with a question of either kind. Of "word" the right choice
// is "word是" and the wrong ones "word甲", "word乙" and "word丙".
export async function addWords(texts: string[], asked = true) {
  const words = await db
    .insertInto("words")
    .values(
      texts.map((text, i) => ({
        text,
        phonetic: "",
        meaning: `n. ${text}是`,
        rank: 2000 + i,
        easy: true,
      })),
    )
    .returning(["id", "text"])
    .execute();
  for (const word of asked ? words : []) {
    await addQuestion("context", [word.id], {
      story: `Here is a [[${word.text}]].`,
      meaning: `${word.text}是`,
      distractors: [`${word.text}甲`, `${word.text}乙`, `${word.text}丙`],
      why: "因为",
    });
    await addQuestion("translation", [word.id], {
      zh: `这里有一个${word.text}。`,
      en: `Here is a [[${word.text}]].`,
    });
  }
  return words;
}

export async function addQuestion(
  type: "context" | "cloze" | "translation",
  wordIds: number[],
  content: object,
) {
  const { id } = await db
    .insertInto("questions")
    .values({ type, content: JSON.stringify(content) })
    .returning("id")
    .executeTakeFirstOrThrow();
  await db
    .insertInto("question_words")
    .values(wordIds.map((word_id) => ({ word_id, type, question_id: id })))
    .execute();
  return id;
}

// One of the libraries everyone sees.
export async function addLibrary(tag: string, texts: string[], asked = true) {
  const words = await addWords(texts, asked);
  const { id } = await db
    .insertInto("libraries")
    .values({ tag, name: tag })
    .returning("id")
    .executeTakeFirstOrThrow();
  await db
    .insertInto("library_words")
    .values(words.map((word) => ({ library_id: id, word_id: word.id })))
    .execute();
  return { id, words };
}

let people = 0;

// Someone with an account who learns from these libraries.
export async function player(libraryIds: number[] = []) {
  const api = visitor();
  const username = `player${++people}`;
  const { id } = await ok(api.auth.register.$post({ json: { username, password: "secret1" } }));
  if (libraryIds.length > 0) {
    await ok(api.libraries.selected.$put({ json: { ids: libraryIds } }));
  }
  return { api, id, username };
}

// What someone remembers of a word, as if they had learned it a while ago.
export const remembered = (userId: number, wordId: number, more: object = {}) => ({
  user_id: userId,
  word_id: wordId,
  due_at: new Date(Date.now() + 86_400_000),
  last_review_at: new Date(Date.now() - 86_400_000),
  stability: 5,
  stability_fast: 5,
  difficulty: 5,
  state: 2,
  schedule_status: "review" as const,
  learning_step: 0,
  scheduled_days: 2,
  reps: 3,
  lapses: 0,
  ...more,
});
