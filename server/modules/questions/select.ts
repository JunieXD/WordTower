import { sql } from "kysely";
import type { Kind } from "../../../shared/pace.ts";
import type { Executor } from "../../platform/db.ts";
import { isChosen, isLearned } from "../libraries/service.ts";
import { RAREST } from "../memory/level.ts";

// Which question comes next.

// How often something new comes although words are due. The more are, the less: someone who keeps
// meeting new words while the old ones pile up ends up remembering few of either. The numbers here
// were chosen with scripts/simulate.ts, which plays months of days; look there before changing them.
const newShare = (due: number) => Math.max(0.06, 0.4 * Math.exp(-due / 15));

// Of the words due, which first: the one most likely to be forgotten, which is the one that has
// waited longest for the time it was to be remembered.
const URGENCY = sql`extract(epoch FROM now() - uw.last_review_at)
  / greatest(1, extract(epoch FROM uw.due_at - uw.last_review_at))`;

// How much of that is four words at once, once someone has met a few. It counts as something new
// because most of the four are.
const CLOZE_SHARE = 0.28;
const WORDS_BEFORE_CLOZE = 15;

// Using a word oneself is for those that have stayed for some days.
const TRANSLATION_SHARE = 0.25;
const DAYS_BEFORE_TRANSLATION = 3;

// Spelling it, for those that have stayed longer: it goes wrong more often than the meaning does, and
// whatever goes wrong comes back and takes the place of others.
const SPELLING_SHARE = 0.4;
const DAYS_BEFORE_SPELLING = 7;
// Of the translations those can be asked so that are about one plain word.
const SPELLABLE = sql`content->>'en' ~ '\\[\\[[A-Za-z]{3,14}\\]\\]'`;
// And those be put together that are right in one order only: an adverb goes in several places.
const ONE_ORDER = sql`content->>'en' ~ '\\[\\[.+\\]\\]' AND content->>'en' !~ 'ly\\]\\]'`;

// A question, and whether it, a translation, is asked as a word to spell.
export type Next = { id: number; spelling: boolean };
const plain = (id: number | null): Next | null => (id === null ? null : { id, spelling: false });
const spelled = (id: number | null): Next | null => (id === null ? null : { id, spelling: true });

async function first(query: ReturnType<typeof sql<{ question_id: number }>>, trx: Executor) {
  return (await query.execute(trx)).rows[0]?.question_id ?? null;
}

// Of a word's questions, one they haven't had, the most common meaning first, or else the one they
// had longest ago.
function questionOf(userId: number, kind: Exclude<Kind, "cloze">, wordId: number) {
  const type = kind === "spelling" ? "translation" : kind;
  const fit = kind === "spelling" ? SPELLABLE : kind === "translation" ? ONE_ORDER : sql`true`;
  return sql<{ question_id: number }>`
    SELECT qw.question_id
    FROM question_words qw
    LEFT JOIN LATERAL (
      SELECT max(a.answered_at) AS last FROM answers a
      WHERE a.user_id = ${userId} AND a.question_id = qw.question_id
    ) seen ON true
    WHERE qw.word_id = ${wordId} AND qw.type = ${type} AND NOT qw.retired
      AND (SELECT ${fit} FROM questions WHERE id = qw.question_id)
    ORDER BY seen.last NULLS FIRST, qw.place, random()
    LIMIT 1`;
}

type Found = { word_id: number; stability: number | null };

// A new word is the one of so many, taken at random, that is nearest to someone's reach
// (memory/level.ts).
const LOOK_AT = 12;

// The word to ask about: a new one or one that is due, and when there are neither the one due soonest.
// A new one is first of all one they have looked up that is in a library they chose, too: there is no
// doubt that they don't know it. What is only in their notebook comes as often as from any library, or
// whoever looks up a lot would hardly meet the words they came for. Never one from the last few
// questions; and one looked up within the hour, whose meaning they still have before their eyes, only
// when there is nothing else.
async function nextWord(trx: Executor, userId: number, newFirst: boolean) {
  const { rows: asked } = await sql<{ word_id: number }>`
    SELECT qw.word_id FROM (
      SELECT question_id FROM answers WHERE user_id = ${userId} ORDER BY answered_at DESC LIMIT 4
    ) a JOIN question_words qw USING (question_id)`.execute(trx);
  const { rows: lookedUp } = await sql<{ word_id: number }>`
    SELECT DISTINCT word_id FROM lookups
    WHERE user_id = ${userId} AND looked_at > now() - interval '1 hour'`.execute(trx);
  const last = asked.map((row) => row.word_id);
  const known = lookedUp.map((row) => row.word_id);
  return (
    (await wordFrom(trx, userId, newFirst, [...last, ...known])) ??
    (known.length > 0 ? wordFrom(trx, userId, newFirst, last) : null)
  );
}

// The same, but none of the `passed`.
async function wordFrom(trx: Executor, userId: number, newFirst: boolean, passed: number[]) {
  const askable = (word: "uw.word_id" | "lw.word_id" | "l.word_id") => sql`EXISTS (
      SELECT 1 FROM question_words qw
      WHERE qw.word_id = ${sql.ref(word)} AND qw.type = 'context' AND NOT qw.retired)
    AND ${sql.ref(word)} <> ALL (${passed}::int[])`;

  const met = (when: ReturnType<typeof sql>, order: ReturnType<typeof sql>) => sql<Found>`
    SELECT uw.word_id, uw.stability FROM user_words uw
    WHERE uw.user_id = ${userId} AND ${when}
      AND ${isLearned(userId, "uw.word_id")} AND ${askable("uw.word_id")}
    ORDER BY ${order} LIMIT 1`;
  const lookedUp = sql<Found>`
    SELECT l.word_id, NULL AS stability FROM lookups l
    WHERE l.user_id = ${userId} AND ${isChosen(userId, "l.word_id")} AND ${askable("l.word_id")}
      AND NOT EXISTS (
        SELECT 1 FROM user_words uw WHERE uw.user_id = ${userId} AND uw.word_id = l.word_id)
    ORDER BY l.looked_at DESC LIMIT 1`;
  // From a random place in the library on, and round to it again.
  const place = Math.random();
  const unmet = (where: ReturnType<typeof sql>) => sql`
    SELECT lw.word_id FROM library_words lw
    WHERE lw.library_id = ul.library_id AND ${where} AND ${askable("lw.word_id")}
      AND NOT EXISTS (
        SELECT 1 FROM user_words uw WHERE uw.user_id = ${userId} AND uw.word_id = lw.word_id)
    ORDER BY lw.shuffle LIMIT ${LOOK_AT}`;
  const fresh = sql<Found>`
    SELECT word.word_id, NULL AS stability
    FROM (SELECT library_id FROM user_libraries WHERE user_id = ${userId} ORDER BY random()) ul
    CROSS JOIN LATERAL (
      SELECT near.word_id FROM (
        (${unmet(sql`lw.shuffle >= ${place}`)}) UNION ALL (${unmet(sql`lw.shuffle < ${place}`)})
        LIMIT ${LOOK_AT}
      ) near
      JOIN words w ON w.id = near.word_id
      JOIN users u ON u.id = ${userId}
      ORDER BY abs(ln(coalesce(w.rank, ${RAREST}) / u.reach)) LIMIT 1
    ) word
    LIMIT 1`;

  const urgent = met(sql`uw.due_at <= now()`, sql`${URGENCY} DESC`);
  const order = newFirst ? [lookedUp, fresh, urgent] : [urgent, lookedUp, fresh];
  const soonest = met(sql`true`, sql`uw.due_at`);
  for (const query of [...order, soonest]) {
    const word = (await query.execute(trx)).rows[0];
    if (word) return word;
  }
  return null;
}

// A cloze they haven't had, of words from their libraries: with as many as possible that are due, then
// that they have met.
const clozeFor = (userId: number) => sql<{ question_id: number }>`
  SELECT qw.question_id
  FROM question_words qw
  LEFT JOIN user_words uw ON uw.user_id = ${userId} AND uw.word_id = qw.word_id
  WHERE qw.type = 'cloze' AND NOT qw.retired AND NOT EXISTS (
    SELECT 1 FROM answers a WHERE a.user_id = ${userId} AND a.question_id = qw.question_id)
  GROUP BY qw.question_id
  HAVING bool_and(${isLearned(userId, "qw.word_id")})
  ORDER BY count(*) FILTER (WHERE uw.due_at <= now()) DESC, count(uw.word_id) DESC, random()
  LIMIT 1`;

// For the tower, from the libraries someone learns from; null when there is nothing to ask. A word
// is first met in a story, later among others, and spelled or used in a sentence once it has stayed.
export async function nextQuestion(trx: Executor, userId: number): Promise<Next | null> {
  const { rows } = await sql<{ met: number; due: number }>`SELECT
    (SELECT count(*) FROM (
      SELECT 1 FROM user_words WHERE user_id = ${userId} LIMIT ${WORDS_BEFORE_CLOZE}) m) AS met,
    (SELECT count(*) FROM (
      SELECT 1 FROM user_words uw WHERE uw.user_id = ${userId} AND uw.due_at <= now()
        AND ${isLearned(userId, "uw.word_id")} LIMIT 60) d) AS due`.execute(trx);
  const { met, due } = rows[0] ?? { met: 0, due: 0 };

  const somethingNew = Math.random() < newShare(due);
  if (somethingNew && met >= WORDS_BEFORE_CLOZE && Math.random() < CLOZE_SHARE) {
    const cloze = await first(clozeFor(userId), trx);
    if (cloze !== null) return plain(cloze);
  }
  const word = await nextWord(trx, userId, somethingNew);
  if (!word) return null;
  const { word_id: id, stability } = word;
  const days = stability ?? 0;
  if (days >= DAYS_BEFORE_TRANSLATION && Math.random() < TRANSLATION_SHARE) {
    const translation = await first(questionOf(userId, "translation", id), trx);
    if (translation !== null) return plain(translation);
  }
  if (days >= DAYS_BEFORE_SPELLING && Math.random() < SPELLING_SHARE) {
    const spelling = await first(questionOf(userId, "spelling", id), trx);
    if (spelling !== null) return spelled(spelling);
  }
  return plain(await first(questionOf(userId, "context", id), trx));
}

// In the middle of a run whose libraries have nothing left to ask, because they were changed: of
// the words they have met, the one longest ago.
export async function metQuestion(trx: Executor, userId: number) {
  const question = await first(
    sql`
      SELECT qw.question_id FROM user_words uw
      JOIN question_words qw
        ON qw.word_id = uw.word_id AND qw.type = 'context' AND NOT qw.retired
      WHERE uw.user_id = ${userId}
      ORDER BY uw.last_review_at LIMIT 1`,
    trx,
  );
  return plain(question);
}

// How rare the words of the daily challenge are, by their place by frequency: about the 1400th on
// the first floor, the 6000th on the tenth and the 28000th on the twentieth.
const rarityAt = (floor: number) => Math.min(30_000, 1200 * 1.17 ** floor);
const DAILY_CLOZE_SHARE = 0.15;
const DAILY_SPELLING_SHARE = 0.15;

// The day's question for this place, the same for everyone: chosen by whoever gets there first. A
// translation is one to spell.
export async function dailyQuestion(
  trx: Executor,
  day: string,
  floor: number,
  no: number,
): Promise<Next | null> {
  const chosen = () =>
    trx
      .selectFrom("daily_questions as d")
      .innerJoin("questions as q", "q.id", "d.question_id")
      .select(["q.id", sql<boolean>`q.type = 'translation'`.as("spelling")])
      .where("d.day", "=", day)
      .where("d.floor", "=", floor)
      .where("d.no", "=", no)
      .executeTakeFirst();
  const already = await chosen();
  if (already) return already;

  // About words the day hasn't asked about, as near as can be to how rare they should be; and a
  // story about a word's most common meaning, as nobody knows how rare the others are.
  const wanted = rarityAt(floor);
  const which = Math.random();
  const types =
    which < DAILY_CLOZE_SHARE
      ? ["cloze", "context"]
      : which < DAILY_CLOZE_SHARE + DAILY_SPELLING_SHARE
        ? ["translation", "context"]
        : ["context"];
  for (const type of types) {
    const question = await first(
      sql`
        SELECT question_id FROM (
          SELECT qw.question_id, abs(ln(w.rank / ${wanted}::float8)) AS off
          FROM words w JOIN question_words qw ON qw.word_id = w.id
          WHERE qw.type = ${type} AND (qw.type = 'cloze' OR qw.place = 1)
            ${type === "translation" ? sql`AND (SELECT ${SPELLABLE} FROM questions WHERE id = qw.question_id)` : sql``}
            AND NOT qw.retired AND w.rank IS NOT NULL AND NOT EXISTS (
            SELECT 1 FROM question_words mine
            JOIN question_words asked ON asked.word_id = mine.word_id
            JOIN daily_questions d ON d.question_id = asked.question_id AND d.day = ${day}
            WHERE mine.question_id = qw.question_id)
          ORDER BY off LIMIT 200
        ) near ORDER BY random() LIMIT 1`,
      trx,
    );
    if (question === null) continue;
    await trx
      .insertInto("daily_questions")
      .values({ day, floor, no, question_id: question })
      .onConflict((oc) => oc.doNothing())
      .execute();
    // Someone else may have been a moment faster: here, or with this question somewhere else.
    return (await chosen()) ?? dailyQuestion(trx, day, floor, no);
  }
  return null;
}
