import { sql } from "kysely";
import { containing, db } from "../../platform/db.ts";
import { hasQuestion, isLearned, isNoted, noteWord } from "../libraries/service.ts";
import { lookedUpAgain } from "../memory/service.ts";

const SENSE = ["w.id", "w.text", "w.phonetic", "w.meaning"] as const;
const COLUMNS = [...SENSE, hasQuestion(sql`w.id`).as("asked")] as const;

const SHOWN = 12;

const formOf = (text: string) => sql<number>`(SELECT word_id FROM word_forms WHERE form = ${text})`;

// Exact matches first, then words it is a form of ("went"), and those that begin with it; and when
// they are few, those it is somewhere inside of.
export async function search(q: string) {
  const text = q.toLowerCase();
  const like = text.replace(/[\\%_]/g, "\\$&");
  const word = sql<string>`lower(w.text)`;
  const near = sql<number>`(
    SELECT id FROM words WHERE lower(text) LIKE ${`${like}%`} UNION ${formOf(text)})`;
  const found = await db
    .selectFrom("words as w")
    .select(COLUMNS)
    .where("w.id", "in", near)
    .orderBy(sql`${word} = ${text}`, "desc")
    .orderBy(sql`w.id IN ${formOf(text)}`, "desc")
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

// A word as it stands in a text, without what is only written on to it: "Mia's", "didn’t", "café".
function bare(token: string) {
  const text = token.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace("’", "'").trim();
  if (text === "can't") return "can";
  if (text === "won't") return "will";
  return text.replace(/(?:n't|'(?:s|m|re|ll|ve|d))$/, "");
}

// What a word from a text means: as it stands there, and as a form of others ("left" is 左边的, and
// of "leave"), the more common first. All of them: the page has to know when one is being asked
// about. In a question that is kept, unless it may be one of several.
export async function lookUp(userId: number, token: string, questionId: number | undefined) {
  const text = bare(token);
  const senses = () =>
    db
      .selectFrom("words as w")
      .select([...COLUMNS, isNoted(userId).as("noted")])
      .where(
        "w.id",
        "in",
        sql<number>`(SELECT id FROM words WHERE lower(text) = ${text} UNION ${formOf(text)})`,
      )
      .orderBy("w.rank", (ob) => ob.asc().nullsLast())
      .execute();
  const found = await senses();
  const [only, another] = found;
  if (!only || another || questionId === undefined) return found;
  await keep(userId, only.id, questionId);
  return senses();
}

// Whoever looks a word up doesn't know it: it goes into their notebook, as one to learn or to learn
// again. But not those the question asks about, which come with the answer; and once in an hour, for
// they may well go back to it while they read. All of it or nothing, for the next time to try again.
async function keep(userId: number, wordId: number, questionId: number) {
  await db.transaction().execute(async (trx) => {
    // One after the other, or two first words at once would each start a notebook.
    await trx.selectFrom("users").select("id").where("id", "=", userId).forUpdate().execute();
    const { rows } = await sql`INSERT INTO lookups (user_id, word_id, question_id)
      SELECT ${userId}, ${wordId}, q.id FROM questions q
      WHERE q.id = ${questionId} AND NOT EXISTS (
          SELECT 1 FROM question_words qw WHERE qw.question_id = q.id AND qw.word_id = ${wordId})
        AND NOT EXISTS (
          SELECT 1 FROM lookups l WHERE l.user_id = ${userId} AND l.word_id = ${wordId}
            AND l.question_id = q.id AND l.looked_at > now() - interval '1 hour')
      RETURNING word_id`.execute(trx);
    if (rows.length === 0) return;
    await lookedUpAgain(trx, userId, wordId);
    await noteWord(trx, userId, wordId);
  });
}

// Finds each of the words typed in: itself, or what it is a form of.
export async function recognize(typed: string[]) {
  const unique = [...new Set(typed.map(bare).filter(Boolean))];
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

// How a word stands with someone who has met it: `due` for another look, `firm` when there are three
// weeks or more from one look to the next, or on the way there.
export const STANDINGS = ["due", "going", "firm"] as const;
export type Standing = (typeof STANDINGS)[number];

const PAGE = 50;

// The words someone has met, those to come back soonest first: from the start, or on from the one that
// was `last` on the page before, whatever has become of the others since; and those of them someone is
// `looking` for.
export async function metWords(
  userId: number,
  only: Standing | undefined,
  last: { dueAt: string; id: number } | undefined,
  looking?: string,
) {
  const like = containing(looking ?? "");
  const met = db
    .selectFrom("user_words as uw")
    .innerJoin("words as w", "w.id", "uw.word_id")
    .select([
      ...SENSE,
      "uw.due_at",
      "uw.lapses",
      sql<Standing>`CASE
        WHEN uw.due_at <= now() AND ${isLearned(userId, "uw.word_id")} THEN 'due'
        WHEN uw.due_at - uw.last_review_at >= interval '21 days' THEN 'firm'
        ELSE 'going' END`.as("standing"),
    ])
    .where("uw.user_id", "=", userId);
  const [counts, words] = await Promise.all([
    db
      .selectFrom(met.as("m"))
      .select(({ fn }) => ["standing", fn.countAll<number>().as("words")])
      .groupBy("standing")
      .execute(),
    db
      .selectFrom(met.as("m"))
      .selectAll()
      .$if(only !== undefined, (qb) => qb.where("standing", "=", only ?? "due"))
      .$if(last !== undefined, (qb) =>
        qb.where(sql<boolean>`(due_at, id) > (${last?.dueAt}::timestamptz, ${last?.id}::int)`),
      )
      .$if(looking !== undefined, (qb) =>
        qb.where((eb) => eb.or([eb("text", "ilike", like), eb("meaning", "ilike", like)])),
      )
      .orderBy("due_at")
      .orderBy("id")
      .limit(PAGE + 1)
      .execute(),
  ]);
  const count = (standing: Standing) => counts.find((row) => row.standing === standing)?.words ?? 0;
  return {
    counts: { due: count("due"), going: count("going"), firm: count("firm") },
    words: words
      .slice(0, PAGE)
      .map(({ due_at, ...word }) => ({ ...word, dueAt: due_at.toISOString() })),
    more: words.length > PAGE,
  };
}
