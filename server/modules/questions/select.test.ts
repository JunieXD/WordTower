import { sql } from "kysely";
import { beforeAll, expect, test } from "vitest";
import { ok } from "../../../test/client.ts";
import { addLibrary, addQuestion, player, remembered, wordsOf } from "../../../test/fixtures.ts";
import { enter, questionOf, send, solve } from "../../../test/play.ts";
import { db } from "../../platform/db.ts";
import { nextQuestion } from "./select.ts";

let library = 0;
let words: { id: number; text: string }[] = [];
beforeAll(async () => {
  ({ id: library, words } = await addLibrary("cet4", wordsOf("four", 80)));
});

test("new words are asked about in stories, those that have stayed also to be spelled or translated", async () => {
  const { id } = await player([library]);
  const [fresh, old] = [words[1], words[2]];
  if (!fresh || !old) throw new Error("Too few words");
  const types = async () => {
    const seen = new Set<string>();
    for (let i = 0; i < 60; i++) {
      const next = await nextQuestion(db, id);
      const { type, word_id } = await db
        .selectFrom("question_words")
        .select(["type", "word_id"])
        .where("question_id", "=", next?.id ?? 0)
        .executeTakeFirstOrThrow();
      if (type === "translation") expect(word_id).toBe(old.id);
      seen.add(next?.spelling ? "spelling" : type);
    }
    return [...seen].sort();
  };
  expect(await types()).toEqual(["context"]);
  await db
    .insertInto("user_words")
    .values([
      remembered(id, fresh.id, { stability: 1 }),
      remembered(id, old.id, { stability: 9, due_at: new Date(Date.now() - 1000) }),
    ])
    .execute();
  expect(await types()).toEqual(["context", "spelling", "translation"]);

  // An adverb goes in more than one place, so there is no telling whether a sentence is right.
  await sql`UPDATE questions SET content = ${JSON.stringify({ zh: "", en: "He [[slowly]] came." })}
    WHERE type = 'translation' AND id IN (
      SELECT question_id FROM question_words WHERE word_id = ${old.id})`.execute(db);
  expect(await types()).toEqual(["context", "spelling"]);
});

test("a word is first asked about in its most common meaning", async () => {
  const { id: meanings, words: many } = await addLibrary("many", wordsOf("many", 12));
  const { id } = await player([meanings]);
  const again = new Set<number>();
  for (const word of many) {
    const content = {
      story: `A [[${word.text}]].`,
      meaning: "别的",
      distractors: ["甲", "乙", "丙"],
    };
    const other = await addQuestion("context", [word.id], { ...content, why: "" });
    await db
      .updateTable("question_words")
      .set({ place: 2 })
      .where("question_id", "=", other)
      .execute();
    again.add(other);
  }
  const next = () => db.transaction().execute((trx) => nextQuestion(trx, id));
  for (let i = 0; i < 20; i++) expect(again.has((await next())?.id ?? 0)).toBe(false);
});

test("of the words due the one nearest to being forgotten comes first, and none twice in a row", async () => {
  const { api, id } = await player([library]);
  let run = await enter(api);
  const hour = 3_600_000;
  const now = Date.now();
  const due = words.slice(20, 50);
  await db
    .insertInto("user_words")
    .values(
      due.map((word, i) =>
        // Learned a day ago to be asked again an hour later, or a month ago for yesterday.
        i === 7
          ? remembered(id, word.id, {
              last_review_at: new Date(now - 24 * hour),
              due_at: new Date(now - 23 * hour),
              stability: 1,
            })
          : remembered(id, word.id, {
              last_review_at: new Date(now - 30 * 24 * hour),
              due_at: new Date(now - 25 * hour),
              stability: 1,
            }),
      ),
    )
    .execute();
  const asked: string[] = [];
  for (let i = 0; i < 14; i++) {
    ({ run } = await ok(send(api, run.id, run.questionNo, solve(run.question, true))));
    if (run.question?.type !== "context") throw new Error("Learned too long ago to be spelled");
    asked.push(run.question.word);
  }
  for (const [i, word] of asked.entries()) expect(asked.slice(i + 1, i + 4)).not.toContain(word);
  const reviewed = asked.filter((word) => due.some((d) => d.text === word));
  expect(reviewed[0]).toBe(due[7]?.text);
  // Among so many that wait, hardly a new one.
  expect(reviewed.length).toBeGreaterThan(asked.length / 2);
});

test("new words are about as rare as someone can manage", async () => {
  // From the hundredth word by frequency to the 23000th.
  const { id: wide, words: all } = await addLibrary("wide", wordsOf("wide", 40));
  for (const [i, { id }] of all.entries()) {
    const rank = Math.round(100 * 1.15 ** i);
    await db.updateTable("words").set({ rank }).where("id", "=", id).execute();
  }
  const { id } = await player([wide]);
  const middleRank = async (reach: number) => {
    await db.updateTable("users").set({ reach }).where("id", "=", id).execute();
    const ranks: number[] = [];
    for (let i = 0; i < 31; i++) {
      const next = await nextQuestion(db, id);
      const word = await db
        .selectFrom("question_words as qw")
        .innerJoin("words as w", "w.id", "qw.word_id")
        .select("w.rank")
        .where("qw.question_id", "=", next?.id ?? 0)
        .executeTakeFirstOrThrow();
      ranks.push(word.rank ?? 0);
    }
    return ranks.sort((a, b) => a - b)[15];
  };
  expect(await middleRank(300)).toBeLessThan(1000);
  expect(await middleRank(9000)).toBeGreaterThan(4000);
});

test("four words at once come instead of new ones, so hardly while many wait", async () => {
  const { id: mixed, words: some } = await addLibrary("mixed", wordsOf("mixed", 80));
  // Too rare for a place by frequency, so the daily challenge has none of them.
  await db.updateTable("words").set({ rank: null }).where("text", "like", "mixed%").execute();
  const four = some.slice(60, 64);
  const cloze = await addQuestion(
    "cloze",
    four.map((word) => word.id),
    { text: four.map((word) => `[[${word.text}]]`).join(" "), zh: "" },
  );
  const { id } = await player([mixed]);
  const clozes = async () => {
    let count = 0;
    for (let i = 0; i < 150; i++) if ((await nextQuestion(db, id))?.id === cloze) count++;
    return count;
  };
  const met = some.slice(0, 60).map((word) => remembered(id, word.id));
  await db.insertInto("user_words").values(met).execute();
  // Of 150 about 17 with none due, about 3 with sixty.
  expect(await clozes()).toBeGreaterThan(4);
  // None at all with a word in it that they know well.
  const [sure] = four;
  await db
    .insertInto("user_words")
    .values(remembered(id, sure?.id ?? 0, { known_at: new Date() }))
    .execute();
  expect(await clozes()).toBe(0);
  await db
    .deleteFrom("user_words")
    .where("word_id", "=", sure?.id ?? 0)
    .execute();
  await db
    .updateTable("user_words")
    .set({ due_at: new Date(Date.now() - 1000) })
    .where("user_id", "=", id)
    .execute();
  expect(await clozes()).toBeLessThan(11);
});

test("new words come from all of someone's libraries", async () => {
  const other = await addLibrary("other", wordsOf("other", 20));
  const { id } = await player([library, other.id]);
  const from = new Set<number>();
  for (let i = 0; i < 30; i++) {
    const next = await nextQuestion(db, id);
    const { library_id } = await db
      .selectFrom("question_words as qw")
      .innerJoin("library_words as lw", "lw.word_id", "qw.word_id")
      .select("lw.library_id")
      .where("qw.question_id", "=", next?.id ?? 0)
      .executeTakeFirstOrThrow();
    from.add(library_id);
  }
  expect(from).toEqual(new Set([library, other.id]));
});

// The word asked about next, so many times.
async function nextWords(userId: number, times: number) {
  const found = new Set<number>();
  for (let i = 0; i < times; i++) {
    const next = await nextQuestion(db, userId);
    const { word_id } = await db
      .selectFrom("question_words")
      .select("word_id")
      .where("question_id", "=", next?.id ?? 0)
      .executeTakeFirstOrThrow();
    found.add(word_id);
  }
  return [...found];
}

test("a word someone has looked up is the next new one, after a while, if they learn from its library", async () => {
  const other = await addLibrary("aside", wordsOf("aside", 12));
  const { id } = await player([library]);
  const [looked, unchosen, story] = [
    words[70]?.id ?? 0,
    other.words[0]?.id ?? 0,
    words[71]?.id ?? 0,
  ];
  const question_id = await questionOf("context", story);
  const look = (word_id: number, hours: number) =>
    db
      .insertInto("lookups")
      .values({
        user_id: id,
        word_id,
        question_id,
        looked_at: new Date(Date.now() - hours * 3_600_000),
      })
      .execute();
  await look(unchosen, 5);
  await look(looked, 0);
  expect((await nextWords(id, 12)).length).toBeGreaterThan(1);
  await db
    .updateTable("lookups")
    .set({ looked_at: new Date(Date.now() - 2 * 3_600_000) })
    .where("word_id", "=", looked)
    .execute();
  expect(await nextWords(id, 12)).toEqual([looked]);
  await db.insertInto("user_words").values(remembered(id, looked)).execute();
  expect(await nextWords(id, 12)).not.toContain(looked);
});

test("a word someone knows well isn't asked about, unless they know all of them", async () => {
  const { id: few, words: some } = await addLibrary("few", wordsOf("few", 12));
  const { id } = await player([few]);
  const due_at = new Date(Date.now() - 1000);
  await db
    .insertInto("user_words")
    .values(some.map((word) => remembered(id, word.id, { due_at, stability: 1 })))
    .execute();
  const [left] = some;
  await db
    .updateTable("user_words")
    .set({ known_at: new Date() })
    .where("user_id", "=", id)
    .where("word_id", "!=", left?.id ?? 0)
    .execute();
  expect(await nextWords(id, 12)).toEqual([left?.id]);
  await db
    .updateTable("user_words")
    .set({ known_at: new Date() })
    .where("user_id", "=", id)
    .execute();
  expect((await nextWords(id, 1)).length).toBe(1);
});
