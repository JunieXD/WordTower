import { sql } from "kysely";
import type { QuestionType } from "../../../shared/question.ts";
import type { Executor } from "../../platform/db.ts";

// Which question comes next.

// How often a word that is due goes before a new one.
const REVIEW_SHARE = 0.75;

async function first(query: ReturnType<typeof sql<{ question_id: number }>>, trx: Executor) {
  return (await query.execute(trx)).rows[0]?.question_id ?? null;
}

// Of a word's questions, one they haven't had, or else had longest ago.
function questionOf(userId: number, type: QuestionType, wordId: number) {
  return sql<{ question_id: number }>`
    SELECT qw.question_id
    FROM question_words qw
    LEFT JOIN LATERAL (
      SELECT max(a.answered_at) AS last FROM answers a
      WHERE a.user_id = ${userId} AND a.question_id = qw.question_id
    ) seen ON true
    WHERE qw.word_id = ${wordId} AND qw.type = ${type} AND NOT qw.retired
    ORDER BY seen.last NULLS FIRST, random()
    LIMIT 1`;
}

// Whether a word is in one of the libraries someone learns from.
const inLibraries = (userId: number, word: "uw.word_id" | "qw.word_id") => sql<boolean>`EXISTS (
  SELECT 1 FROM library_words lw JOIN user_libraries ul USING (library_id)
  WHERE ul.user_id = ${userId} AND lw.word_id = ${sql.ref(word)})`;

// The word to ask about: one that is due, a new one from the first library that has any, or
// when there are neither the one due soonest. Never one from the last few questions. Each of these
// goes along an index and stops at the first that will do.
async function nextWord(
  trx: Executor,
  userId: number,
  type: QuestionType,
  recent: number[],
  random: () => number,
) {
  const askable = (word: "uw.word_id" | "lw.word_id") => sql`EXISTS (
      SELECT 1 FROM question_words qw
      WHERE qw.word_id = ${sql.ref(word)} AND qw.type = ${type} AND NOT qw.retired)
    AND ${sql.ref(word)} <> ALL (${recent}::int[])`;
  const review = (when: ReturnType<typeof sql>) => sql<{ word_id: number }>`
    SELECT uw.word_id FROM user_words uw
    WHERE uw.user_id = ${userId} AND ${when}
      AND ${inLibraries(userId, "uw.word_id")} AND ${askable("uw.word_id")}
    ORDER BY uw.due_at LIMIT 1`;
  // From a random place in the library on, and round to it again.
  const place = random();
  const unmet = (where: ReturnType<typeof sql>) => sql`
    SELECT lw.word_id FROM library_words lw
    WHERE lw.library_id = ul.library_id AND ${where} AND ${askable("lw.word_id")}
      AND NOT EXISTS (
        SELECT 1 FROM user_words uw WHERE uw.user_id = ${userId} AND uw.word_id = lw.word_id)
    ORDER BY lw.shuffle LIMIT 1`;
  const fresh = sql<{ word_id: number }>`
    SELECT word.word_id FROM user_libraries ul
    CROSS JOIN LATERAL (
      (${unmet(sql`lw.shuffle >= ${place}`)}) UNION ALL (${unmet(sql`lw.shuffle < ${place}`)})
      LIMIT 1
    ) word
    WHERE ul.user_id = ${userId}
    ORDER BY ul.position LIMIT 1`;
  const due = review(sql`uw.due_at <= now()`);
  const order = random() < REVIEW_SHARE ? [due, fresh] : [fresh, due];
  for (const query of [...order, review(sql`true`)]) {
    const word = (await query.execute(trx)).rows[0];
    if (word) return word.word_id;
  }
  return null;
}

// For the tower, from the libraries someone learns from; null when there is nothing to ask.
export async function nextQuestion(
  trx: Executor,
  userId: number,
  type: QuestionType,
  random: () => number,
): Promise<number | null> {
  const { rows: recent } = await sql<{ word_id: number; question_id: number }>`
    SELECT qw.word_id, qw.question_id FROM (
      SELECT question_id FROM answers WHERE user_id = ${userId} ORDER BY answered_at DESC LIMIT 4
    ) a JOIN question_words qw USING (question_id)`.execute(trx);

  // A cloze asks about four words at once, all of them to be from those libraries. One with words
  // that are due goes first.
  if (type === "cloze") {
    const cloze = await first(
      sql`
        SELECT qw.question_id
        FROM question_words qw
        LEFT JOIN user_words uw ON uw.user_id = ${userId} AND uw.word_id = qw.word_id
        WHERE qw.type = 'cloze' AND NOT qw.retired AND NOT EXISTS (
          SELECT 1 FROM answers a WHERE a.user_id = ${userId} AND a.question_id = qw.question_id)
        GROUP BY qw.question_id
        HAVING bool_and(${inLibraries(userId, "qw.word_id")})
        ORDER BY count(*) FILTER (WHERE uw.due_at <= now()) DESC, random()
        LIMIT 1`,
      trx,
    );
    if (cloze !== null) return cloze;
  }

  const kind = type === "cloze" ? "context" : type;
  const wordId = await nextWord(
    trx,
    userId,
    kind,
    recent.map((r) => r.word_id),
    random,
  );
  if (wordId !== null) return first(questionOf(userId, kind, wordId), trx);
  // Not every word has a translation yet.
  return kind === "context" ? null : nextQuestion(trx, userId, "context", random);
}

// In the middle of a run whose libraries have nothing left to ask, because they were changed or
// their questions are still being written: of the words they have met, the one longest ago.
export async function metQuestion(trx: Executor, userId: number) {
  return first(
    sql`
      SELECT qw.question_id FROM user_words uw
      JOIN question_words qw
        ON qw.word_id = uw.word_id AND qw.type = 'context' AND NOT qw.retired
      WHERE uw.user_id = ${userId}
      ORDER BY uw.last_review_at LIMIT 1`,
    trx,
  );
}

// How hard the words of the daily challenge are, by how high it has got.
const DAILY_TAGS: { upTo: number; weights: Record<string, number> }[] = [
  { upTo: 5, weights: { zk: 50, gk: 30, cet4: 15, cet6: 5 } },
  { upTo: 10, weights: { zk: 25, gk: 35, cet4: 25, cet6: 10, ky: 5 } },
  { upTo: 15, weights: { zk: 10, gk: 25, cet4: 35, cet6: 20, ky: 10 } },
  { upTo: 20, weights: { zk: 5, gk: 15, cet4: 35, cet6: 25, ky: 20 } },
  { upTo: Infinity, weights: { gk: 10, cet4: 25, cet6: 35, ky: 30 } },
];

function dailyTag(floor: number, random: () => number) {
  const weights = DAILY_TAGS.find(({ upTo }) => floor <= upTo)?.weights ?? {};
  let roll = random() * 100;
  for (const [tag, weight] of Object.entries(weights)) {
    roll -= weight;
    if (roll < 0) return tag;
  }
  return "cet4";
}

// The day's question for this place, the same for everyone: chosen by whoever gets there first.
export async function dailyQuestion(
  trx: Executor,
  day: string,
  floor: number,
  no: number,
  type: QuestionType,
  random: () => number,
): Promise<number | null> {
  const chosen = () =>
    trx
      .selectFrom("daily_questions")
      .select("question_id")
      .where("day", "=", day)
      .where("floor", "=", floor)
      .where("no", "=", no)
      .executeTakeFirst();
  const already = await chosen();
  if (already) return already.question_id;

  // About words the day hasn't asked about. Each kind falls back to the plentiful one.
  for (const kind of new Set<QuestionType>([type, "context"])) {
    const question = await first(
      sql`
        SELECT qw.question_id
        FROM libraries l JOIN library_words lw ON lw.library_id = l.id
        JOIN question_words qw
          ON qw.word_id = lw.word_id AND qw.type = ${kind} AND NOT qw.retired
        WHERE l.tag = ${dailyTag(floor, random)} AND NOT EXISTS (
          SELECT 1 FROM question_words mine
          JOIN question_words asked ON asked.word_id = mine.word_id
          JOIN daily_questions d ON d.question_id = asked.question_id AND d.day = ${day}
          WHERE mine.question_id = qw.question_id)
        ORDER BY random() LIMIT 1`,
      trx,
    );
    if (question === null) continue;
    await trx
      .insertInto("daily_questions")
      .values({ day, floor, no, question_id: question })
      .onConflict((oc) => oc.doNothing())
      .execute();
    // Someone else may have been a moment faster: here, or with this question somewhere else.
    return (await chosen())?.question_id ?? dailyQuestion(trx, day, floor, no, type, random);
  }
  return null;
}
