import { sql } from "kysely";
import { jsonArrayFrom } from "kysely/helpers/postgres";
import { db } from "../../platform/db.ts";
import { LlmError } from "../../platform/llm.ts";
import { log } from "../../platform/log.ts";
import { checkContext, checkTranslation, type HardWords } from "./check.ts";
import { type Entry, tokens, worthAsking } from "./words.ts";
import { writePairs } from "./write.ts";

// Writes questions for words that have none yet and that someone wants to learn: those people put
// in libraries of their own, and what is left of the built-in ones.

const BATCH = 4;
// A word whose drafts keep failing is left for later, longer each time.
const MOST_TRIES = 5;

// By the same rule as scripts/lexicon.ts: 中考 words and the most frequent for easy targets, 高考
// words too for the others.
const hardWords: HardWords = async (words, easy) => {
  if (words.length === 0) return [];
  const parts = [
    ...new Set(words.flatMap((word) => [word, ...tokens(word.replace(/[-'’]/g, " "))])),
  ];
  const { rows } = await sql<{ known: string }>`
    SELECT t.word AS known FROM unnest(${parts}::text[]) AS t(word)
    WHERE length(t.word) < 3 OR EXISTS (
      SELECT 1 FROM words w
      WHERE (lower(w.text) = t.word OR w.id IN (SELECT word_id FROM word_forms WHERE form = t.word))
        AND (w.rank <= ${easy ? 1500 : 3000} OR ${easy ? sql`w.easy AND w.rank <= 4000` : sql`w.easy`}))`.execute(
    db,
  );
  const known = new Set(rows.map((row) => row.known));
  return words.filter(
    (word) => !known.has(word) && !word.split(/[-'’]/).every((part) => known.has(part)),
  );
};

type Missing = Entry & { id: number; context: boolean; translation: boolean };

const has = (type: string) => sql<boolean>`EXISTS (
  SELECT 1 FROM question_words qw
  WHERE qw.word_id = w.id AND qw.type = ${type} AND NOT qw.retired)`;

async function nextWords(): Promise<Missing[]> {
  const wanted = sql<boolean>`EXISTS (SELECT 1 FROM library_words lw JOIN user_libraries ul USING (library_id) WHERE lw.word_id = w.id)`;
  const words = await db
    .selectFrom("words as w")
    .select((eb) => [
      "w.id",
      "w.text",
      "w.meaning",
      "w.rank",
      "w.easy",
      has("context").as("context"),
      has("translation").as("translation"),
      jsonArrayFrom(
        eb.selectFrom("word_forms as f").select("f.form").whereRef("f.word_id", "=", "w.id"),
      ).as("forms"),
    ])
    .where((eb) =>
      eb.exists(
        eb
          .selectFrom("library_words as lw")
          .select("lw.word_id")
          .whereRef("lw.word_id", "=", "w.id"),
      ),
    )
    .where((eb) => eb.or([eb.not(has("context")), eb.not(has("translation"))]))
    .where("w.tries", "<", MOST_TRIES)
    .where((eb) =>
      eb.or([
        eb("w.tried_at", "is", null),
        eb("w.tried_at", "<", sql<Date>`now() - interval '1 hour' * power(4, w.tries)`),
      ]),
    )
    .orderBy(wanted, "desc")
    .orderBy("w.tries")
    .orderBy("w.rank", (ob) => ob.asc().nullsLast())
    .limit(BATCH)
    .execute();
  return words.map(({ forms, ...word }) => ({ ...word, forms: forms.map((f) => f.form) }));
}

async function keep(type: "context" | "translation", wordId: number, content: object) {
  await db.transaction().execute(async (trx) => {
    const { id } = await trx
      .insertInto("questions")
      .values({ type, content: JSON.stringify(content) })
      .returning("id")
      .executeTakeFirstOrThrow();
    await trx
      .insertInto("question_words")
      .values({ word_id: wordId, type, question_id: id })
      .execute();
  });
}

// One batch; returns whether there may be more to do.
export async function fillQuestions() {
  const words = await nextWords();
  if (words.length === 0) return false;
  const worth = words.filter((word) => worthAsking(word.meaning, null));
  // Counted before writing, so that words that break something don't come up forever.
  await db
    .updateTable("words")
    .set((eb) => ({ tries: eb("tries", "+", 1), tried_at: sql<Date>`now()` }))
    .where(
      "id",
      "in",
      words.map((word) => word.id),
    )
    .execute();
  if (worth.length === 0) return true;
  try {
    const { drafts } = await writePairs(worth);
    let kept = 0;
    for (const word of worth) {
      const draft = drafts.find((d) => d.word.toLowerCase() === word.text.toLowerCase());
      if (!draft) continue;
      if (!word.context) {
        const checked = await checkContext(draft, word, hardWords);
        if (checked.ok) {
          await keep("context", word.id, checked.content);
          kept++;
        }
      }
      if (!word.translation) {
        const checked = await checkTranslation(draft, word);
        if (checked.ok) {
          await keep("translation", word.id, checked.content);
          kept++;
        }
      }
    }
    log("info", "Questions written", { words: worth.map((word) => word.text), kept });
    return true;
  } catch (error) {
    if (!(error instanceof LlmError)) throw error;
    // Not the words' fault when the model is busy.
    if (error.busy) {
      await db
        .updateTable("words")
        .set((eb) => ({ tries: eb("tries", "-", 1), tried_at: null }))
        .where(
          "id",
          "in",
          words.map((word) => word.id),
        )
        .execute();
    }
    log("warn", "Questions not written", { error });
    return false;
  }
}
