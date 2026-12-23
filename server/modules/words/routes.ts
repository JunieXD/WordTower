import { Hono } from "hono";
import { sql } from "kysely";
import { z } from "zod";
import { db } from "../../platform/db.ts";
import { body, type Env, query, withAccount } from "../../platform/http.ts";
import { rateLimit } from "../../platform/rate-limit.ts";
import { hasQuestion } from "../libraries/service.ts";

const COLUMNS = [
  "w.id",
  "w.text",
  "w.phonetic",
  "w.meaning",
  hasQuestion(sql`w.id`).as("asked"),
] as const;

const SHOWN = 12;

// Exact matches first, then words it is a form of ("went"), and those that begin with it; and when
// they are few, those it is somewhere inside of.
async function search(q: string) {
  const text = q.toLowerCase();
  const like = text.replace(/[\\%_]/g, "\\$&");
  const word = sql<string>`lower(w.text)`;
  const formOf = sql<number>`(SELECT word_id FROM word_forms WHERE form = ${text})`;
  const near = sql<number>`(
    SELECT id FROM words WHERE lower(text) LIKE ${`${like}%`} UNION ${formOf})`;
  const found = await db
    .selectFrom("words as w")
    .select(COLUMNS)
    .where("w.id", "in", near)
    .orderBy(sql`${word} = ${text}`, "desc")
    .orderBy(sql`w.id IN ${formOf}`, "desc")
    .orderBy("w.rank", (ob) => ob.asc().nullsLast())
    .orderBy("w.text")
    .limit(SHOWN)
    .execute();
  if (found.length === SHOWN) return found;
  const inside = await db
    .selectFrom("words as w")
    .select(COLUMNS)
    .where(word, "like", `%${like}%`)
    .where("w.id", "not in", near)
    .orderBy("w.rank", (ob) => ob.asc().nullsLast())
    .orderBy("w.text")
    .limit(SHOWN - found.length)
    .execute();
  return [...found, ...inside];
}

// Finds each of the words typed in: itself, or what it is a form of.
async function recognize(typed: string[]) {
  const unique = [...new Set(typed.map((word) => word.trim().toLowerCase()).filter(Boolean))];
  const list = sql`${unique}::text[]`;
  const [exact, forms] = await Promise.all([
    db
      .selectFrom("words as w")
      .select([...COLUMNS, sql<string>`lower(w.text)`.as("typed")])
      .where(sql<boolean>`lower(w.text) = ANY(${list})`)
      .execute(),
    db
      .selectFrom("word_forms as f")
      .innerJoin("words as w", "w.id", "f.word_id")
      .select([...COLUMNS, "f.form as typed"])
      .where(sql<boolean>`f.form = ANY(${list})`)
      .orderBy("w.rank", (ob) => ob.asc().nullsLast())
      .execute(),
  ]);
  const byTyped = new Map<string, (typeof exact)[number]>();
  for (const word of [...exact, ...forms])
    if (!byTyped.has(word.typed)) byTyped.set(word.typed, word);
  const found = new Map(
    [...byTyped.values()].map(({ id, text, phonetic, meaning, asked }) => [
      id,
      { id, text, phonetic, meaning, asked },
    ]),
  );
  return { found: [...found.values()], missing: unique.filter((word) => !byTyped.has(word)) };
}

export const wordRoutes = new Hono<Env>()
  .get("/", withAccount, query(z.object({ q: z.string().trim().min(1).max(40) })), async (c) => {
    rateLimit(`words:${c.var.viewer.id}`, 60, 60_000);
    return c.json(await search(c.req.valid("query").q));
  })
  .post(
    "/recognize",
    withAccount,
    body(
      z.object({ words: z.array(z.string().max(60)).min(1).max(2000, "一次最多识别 2000 个词") }),
    ),
    async (c) => {
      rateLimit(`words:${c.var.viewer.id}`, 60, 60_000);
      return c.json(await recognize(c.req.valid("json").words));
    },
  );
