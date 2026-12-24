// Makes the database say what the dictionary and the question bank say, data/words.jsonl and
// data/bank/. Run again, it adds what is new and takes back what is gone: questions the bank no
// longer has aren't asked any more, unless it has them again, and go for good the next time, except
// that those who had them still find them in their history.
import { existsSync, readFileSync } from "node:fs";
import { sql } from "kysely";
import { z } from "zod";
import { hasQuestion } from "../server/modules/libraries/service.ts";
import { REPORTS_TO_RETIRE } from "../server/modules/questions/feedback.ts";
import { db, type Executor } from "../server/platform/db.ts";
import { migrate } from "../server/platform/migrate.ts";
import { Question } from "../shared/schemas.ts";
import { isEasy, phonetic, readWords } from "./lexicon.ts";

const LIBRARIES = [
  ["zk", "中考"],
  ["gk", "高考"],
  ["cet4", "英语四级"],
  ["cet6", "英语六级"],
  ["ky", "考研"],
  ["ielts", "雅思"],
  ["toefl", "托福"],
  ["gre", "GRE"],
] as const;

const rows = readWords();
type IdOf = (text: string) => number;

async function putWords(trx: Executor): Promise<IdOf> {
  for (let i = 0; i < rows.length; i += 2000) {
    const part = rows.slice(i, i + 2000);
    await trx
      .insertInto("words")
      .values(
        part.map((row) => ({
          text: row.text,
          phonetic: phonetic(row.phonetic),
          meaning: row.meaning,
          rank: row.rank,
          easy: isEasy(row),
        })),
      )
      .onConflict((oc) =>
        oc.column("text").doUpdateSet((eb) => ({
          phonetic: eb.ref("excluded.phonetic"),
          meaning: eb.ref("excluded.meaning"),
          rank: eb.ref("excluded.rank"),
          easy: eb.ref("excluded.easy"),
        })),
      )
      .execute();
  }
  const words = await trx.selectFrom("words").select(["id", "text"]).execute();
  const ids = new Map(words.map(({ id, text }) => [text, id]));
  return (text) => ids.get(text) ?? 0;
}

async function putForms(trx: Executor, idOf: IdOf) {
  const forms = rows.flatMap((row) =>
    row.forms.map((form) => ({ form: form.toLowerCase(), word: idOf(row.text) })),
  );
  const all = sql`unnest(${forms.map(({ form }) => form)}::text[],
    ${forms.map(({ word }) => word)}::int[]) AS f(form, word_id)`;
  await sql`DELETE FROM word_forms w WHERE NOT EXISTS (
    SELECT 1 FROM ${all} WHERE f.form = w.form AND f.word_id = w.word_id)`.execute(trx);
  await sql`INSERT INTO word_forms (form, word_id)
    SELECT form, word_id FROM ${all} ON CONFLICT DO NOTHING`.execute(trx);
  return forms.length;
}

// Has questions asked no more, or again. What people have reported stays as it is
// (server/modules/questions/feedback.ts).
async function turn(trx: Executor, ids: number[], retired: boolean) {
  const { rows: turned } = await sql<{ question_id: number }>`
    UPDATE question_words qw SET retired = ${retired}
    WHERE qw.question_id = ANY (${ids}::int[]) AND qw.retired <> ${retired}
      AND (SELECT count(report) FROM question_feedback f WHERE f.question_id = qw.question_id)
        < ${REPORTS_TO_RETIRE}
    RETURNING qw.question_id`.execute(trx);
  return new Set(turned.map((row) => row.question_id)).size;
}

const Kept = Question.and(z.object({ words: z.array(z.string()) }));

// What was taken back the last time, but for what someone has had. Not what is taken back now: the
// site is still asking it.
async function forgetOld(trx: Executor) {
  await sql`DELETE FROM questions q
    WHERE NOT EXISTS (SELECT 1 FROM question_words WHERE question_id = q.id AND NOT retired)
      AND NOT EXISTS (SELECT 1 FROM answers WHERE question_id = q.id)
      AND NOT EXISTS (SELECT 1 FROM runs WHERE question_id = q.id)
      AND NOT EXISTS (SELECT 1 FROM daily_questions WHERE question_id = q.id)
      AND NOT EXISTS (SELECT 1 FROM question_feedback WHERE question_id = q.id)`.execute(trx);
}

async function putQuestions(trx: Executor, idOf: IdOf) {
  // PostgreSQL writes jsonb its own way, so what is compared is what it makes of each.
  const { rows: there } = await sql<{ id: number; type: string; content: string }>`
    SELECT id, type, content::text AS content FROM questions`.execute(trx);
  const idOfContent = new Map(there.map(({ id, content }) => [content, id]));
  let [added, back, gone] = [0, 0, 0];
  for (const type of ["context", "translation", "cloze"]) {
    const file = `data/bank/${type}.jsonl`;
    if (!existsSync(file)) continue;
    const questions = readFileSync(file, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((line) => Kept.parse(JSON.parse(line)));
    const bank = new Set<string>();
    // The order they were written in, word by word.
    const order: { question: string; word: number; place: number }[] = [];
    const places = new Map<number, number>();
    for (let i = 0; i < questions.length; i += 500) {
      const part = questions.slice(i, i + 500);
      const { rows: normal } = await sql<{ content: string }>`
        SELECT c::jsonb::text AS content
        FROM unnest(${part.map((q) => JSON.stringify(q.content))}::text[]) WITH ORDINALITY AS t(c, n)
        ORDER BY n`.execute(trx);
      const fresh = part.filter((q, k) => {
        const content = normal[k]?.content ?? "";
        const known = bank.has(content) || idOfContent.has(content);
        bank.add(content);
        for (const word of q.words.map(idOf)) {
          const place = (places.get(word) ?? 0) + 1;
          places.set(word, place);
          order.push({ question: content, word, place });
        }
        return !known;
      });
      if (fresh.length === 0) continue;
      const inserted = await trx
        .insertInto("questions")
        .values(fresh.map((q) => ({ type: q.type, content: JSON.stringify(q.content) })))
        .returning(["id", sql<string>`content::text`.as("content")])
        .execute();
      for (const { id, content } of inserted) idOfContent.set(content, id);
      await trx
        .insertInto("question_words")
        .values(
          fresh.flatMap((q, k) =>
            q.words.map((word) => ({
              word_id: idOf(word),
              type: q.type,
              question_id: inserted[k]?.id ?? 0,
            })),
          ),
        )
        .execute();
      added += fresh.length;
    }
    await sql`
      UPDATE question_words qw SET place = o.place
      FROM unnest(
        ${order.map((o) => idOfContent.get(o.question) ?? 0)}::int[],
        ${order.map((o) => o.word)}::int[],
        ${order.map((o) => o.place)}::int[]) AS o(question_id, word_id, place)
      WHERE qw.question_id = o.question_id AND qw.word_id = o.word_id AND qw.place <> o.place`.execute(
      trx,
    );
    const idsOf = (inBank: boolean) =>
      there.filter((q) => q.type === type && bank.has(q.content) === inBank).map(({ id }) => id);
    gone += await turn(trx, idsOf(false), true);
    back += await turn(trx, idsOf(true), false);
  }
  return { added, back, gone };
}

// The built-in ones, without the words there is nothing to ask about: someone can learn all of a
// library.
async function putLibraries(trx: Executor, idOf: IdOf) {
  for (const [tag, name] of LIBRARIES) {
    const { id } = await trx
      .insertInto("libraries")
      .values({ tag, name })
      .onConflict((oc) => oc.column("tag").doUpdateSet({ name }))
      .returning("id")
      .executeTakeFirstOrThrow();
    const words = rows.filter((row) => row.tags.includes(tag)).map((row) => idOf(row.text));
    const wanted = sql`SELECT w.id FROM words w
      WHERE w.id = ANY (${words}::int[]) AND ${hasQuestion(sql`w.id`)}`;
    await sql`DELETE FROM library_words
      WHERE library_id = ${id} AND word_id NOT IN (${wanted})`.execute(trx);
    await sql`INSERT INTO library_words (library_id, word_id)
      SELECT ${id}, wanted.id FROM (${wanted}) wanted ON CONFLICT DO NOTHING`.execute(trx);
  }
}

await migrate();
await db.transaction().execute(async (trx) => {
  const idOf = await putWords(trx);
  const forms = await putForms(trx, idOf);
  await forgetOld(trx);
  const { added, back, gone } = await putQuestions(trx, idOf);
  await putLibraries(trx, idOf);
  console.log(
    `${rows.length} 个词，${forms} 个变形，新增 ${added} 道题，恢复 ${back} 道，不再出 ${gone} 道`,
  );
});
await sql`ANALYZE`.execute(db);
await db.destroy();
