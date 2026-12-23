// Fills the database with the dictionary, the built-in libraries and the question bank, from
// data/words.jsonl and data/bank/. Run again, it adds what is new and leaves the rest alone.
import { existsSync, readFileSync } from "node:fs";
import { sql } from "kysely";
import { z } from "zod";
import { db } from "../server/platform/db.ts";
import { migrate } from "../server/platform/migrate.ts";
import { Question } from "../shared/schemas.ts";
import { isEasy, phonetic, readWords } from "./lexicon.ts";

const LIBRARIES = [
  ["zk", "中考", "初中毕业要会的词"],
  ["gk", "高考", "高中毕业要会的词"],
  ["cet4", "英语四级", "大学英语四级考试的词"],
  ["cet6", "英语六级", "大学英语六级考试的词"],
  ["ky", "考研", "考研英语的词"],
  ["ielts", "雅思", "IELTS 考试的词"],
  ["toefl", "托福", "TOEFL 考试的词"],
  ["gre", "GRE", "GRE 考试的词"],
] as const;

await migrate();
const rows = readWords();
await db.transaction().execute(async (trx) => {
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
  const ids = new Map(
    (await trx.selectFrom("words").select(["id", "text"]).execute()).map((w) => [w.text, w.id]),
  );
  const idOf = (text: string) => ids.get(text) ?? 0;

  const forms = rows.flatMap((row) =>
    row.forms.map((form) => ({ form: form.toLowerCase(), word_id: idOf(row.text) })),
  );
  for (let i = 0; i < forms.length; i += 10_000) {
    await trx
      .insertInto("word_forms")
      .values(forms.slice(i, i + 10_000))
      .onConflict((oc) => oc.doNothing())
      .execute();
  }

  for (const [tag, name, description] of LIBRARIES) {
    const { id } = await trx
      .insertInto("libraries")
      .values({ tag, name, description })
      .onConflict((oc) => oc.column("tag").doUpdateSet({ name, description }))
      .returning("id")
      .executeTakeFirstOrThrow();
    const words = rows.filter((row) => row.tags.includes(tag)).map((row) => idOf(row.text));
    await sql`INSERT INTO library_words (library_id, word_id)
      SELECT ${id}, unnest(${words}::int[]) ON CONFLICT DO NOTHING`.execute(trx);
  }

  const Kept = Question.and(z.object({ words: z.array(z.string()) }));
  const existing = new Set(
    (
      await sql<{ hash: string }>`SELECT content::text AS hash FROM questions`.execute(trx)
    ).rows.map((q) => q.hash),
  );
  let added = 0;
  for (const type of ["context", "translation", "cloze"]) {
    const file = `data/bank/${type}.jsonl`;
    if (!existsSync(file)) continue;
    const questions = readFileSync(file, "utf8")
      .split("\n")
      .filter(Boolean)
      .map((line) => Kept.parse(JSON.parse(line)));
    for (let i = 0; i < questions.length; i += 500) {
      // PostgreSQL writes jsonb its own way, so the comparison is with what it makes of each.
      const part = questions.slice(i, i + 500);
      const { rows: normal } = await sql<{ hash: string }>`
        SELECT c::jsonb::text AS hash FROM unnest(${part.map((q) => JSON.stringify(q.content))}::text[]) WITH ORDINALITY AS t(c, n) ORDER BY n`.execute(
        trx,
      );
      const fresh = part.filter((_, k) => {
        const hash = normal[k]?.hash ?? "";
        if (existing.has(hash)) return false;
        existing.add(hash);
        return true;
      });
      if (fresh.length === 0) continue;
      const inserted = await trx
        .insertInto("questions")
        .values(fresh.map((q) => ({ type: q.type, content: JSON.stringify(q.content) })))
        .returning("id")
        .execute();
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
  }
  console.log(`${rows.length} 个词，${forms.length} 个变形，新增 ${added} 道题`);
});
await sql`ANALYZE`.execute(db);
await db.destroy();
