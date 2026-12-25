import { sql } from "kysely";
import { jsonArrayFrom } from "kysely/helpers/postgres";
import { dayOf } from "../../../shared/day.ts";
import { Answer, Question } from "../../../shared/schemas.ts";
import { containing, db } from "../../platform/db.ts";
import { AppError } from "../../platform/errors.ts";

const PAGE = 20;
const RANKED = 20;

type Summary = {
  id: number;
  day: string | null;
  // Which climb of the tower it was.
  nth: number;
  floor: number;
  hp: number;
  exp: number;
  coins: number;
  answers: number;
  correct: number;
  startedAt: Date;
  endedAt: Date | null;
};

const summaries = (userId: number) => sql`
  SELECT r.id, r.day, r.floor, r.hp, r.exp, r.coins,
    r.started_at AS "startedAt", r.ended_at AS "endedAt",
    row_number() OVER (PARTITION BY r.day IS NULL ORDER BY r.id) AS nth,
    (SELECT count(*) FROM answers a WHERE a.run_id = r.id) AS answers,
    (SELECT count(*) FROM answers a WHERE a.run_id = r.id AND a.correct) AS correct
  FROM runs r WHERE r.user_id = ${userId}`;

// A challenge not finished on its day is over all the same.
function withState(run: Summary) {
  const { startedAt, endedAt, ...rest } = run;
  const open = endedAt === null && (run.day === null || run.day === dayOf(new Date()));
  return {
    ...rest,
    open,
    startedAt: startedAt.toISOString(),
    endedAt: endedAt?.toISOString() ?? null,
  };
}

export async function history(userId: number, before: number | undefined) {
  const { rows } = await sql<Summary>`
    SELECT * FROM (${summaries(userId)}) s
    WHERE answers > 0 ${before === undefined ? sql`` : sql`AND id < ${before}`}
    ORDER BY id DESC LIMIT ${PAGE + 1}`.execute(db);
  return { runs: rows.slice(0, PAGE).map(withState), more: rows.length > PAGE };
}

// What someone has answered, with the questions, and the stars they gave them.
const answersOf = (userId: number) =>
  db
    .selectFrom("answers as a")
    .innerJoin("questions as q", "q.id", "a.question_id")
    .leftJoin("question_feedback as f", (join) =>
      join.onRef("f.question_id", "=", "a.question_id").on("f.user_id", "=", userId),
    )
    .select((eb) => [
      "a.run_id as runId",
      "a.no",
      "a.floor",
      "a.correct",
      "a.given",
      "a.answered_at",
      "q.id",
      "q.type",
      "q.content",
      "f.rating",
      jsonArrayFrom(
        eb
          .selectFrom("question_words as qw")
          .innerJoin("words as w", "w.id", "qw.word_id")
          .select(["w.id", "w.text", "w.phonetic", "w.meaning"])
          .whereRef("qw.question_id", "=", "q.id")
          .orderBy("w.id"),
      ).as("words"),
    ])
    .where("a.user_id", "=", userId);

type Row = Awaited<ReturnType<ReturnType<typeof answersOf>["execute"]>>[number];

const shown = ({ answered_at, given, content, type, ...row }: Row) => ({
  ...row,
  ...Question.parse({ type, content }),
  given: Answer.parse(given),
  answeredAt: answered_at.toISOString(),
});

export async function runDetail(userId: number, runId: number) {
  const [{ rows }, answers] = await Promise.all([
    sql<Summary>`SELECT * FROM (${summaries(userId)}) s WHERE id = ${runId}`.execute(db),
    answersOf(userId).where("a.run_id", "=", runId).orderBy("a.no").execute(),
  ]);
  const [run] = rows;
  if (!run) throw new AppError(404, "not_found", "未找到该记录");
  return { run: withState(run), answers: answers.map(shown) };
}

// One of the questions of a run.
export async function answerIn(userId: number, runId: number, no: number) {
  const answer = await answersOf(userId)
    .where("a.run_id", "=", runId)
    .where("a.no", "=", no)
    .executeTakeFirst();
  if (!answer) throw new AppError(404, "not_found", "未找到该题");
  return shown(answer);
}

const MISTAKES = 30;

// What someone got wrong in all of their runs, the last first: `before` a time, for the pages after the
// first one, and with what they are `looking` for in the question or its words.
export async function mistakes(
  userId: number,
  before: string | undefined,
  looking: string | undefined,
) {
  const like = containing(looking ?? "");
  const answers = await answersOf(userId)
    .where("a.correct", "=", false)
    .$if(before !== undefined, (qb) => qb.where("a.answered_at", "<", new Date(before ?? 0)))
    .$if(looking !== undefined, (qb) =>
      qb.where(sql<boolean>`(EXISTS (
          SELECT 1 FROM question_words qw JOIN words w ON w.id = qw.word_id
          WHERE qw.question_id = q.id AND (w.text ILIKE ${like} OR w.meaning ILIKE ${like}))
        -- Without the brackets around the words it is about.
        OR EXISTS (
          SELECT 1 FROM jsonb_path_query(q.content, '$.** ? (@.type() == "string")') said
          WHERE translate(said #>> '{}', '[]', '') ILIKE ${like}))`),
    )
    .orderBy("a.answered_at", "desc")
    .limit(MISTAKES + 1)
    .execute();
  return { answers: answers.slice(0, MISTAKES).map(shown), more: answers.length > MISTAKES };
}

const LAST = 3;

// The last few times someone was asked about a word.
export async function answersAbout(userId: number, wordId: number) {
  const answers = await answersOf(userId)
    .where((eb) =>
      eb(
        "a.question_id",
        "in",
        eb.selectFrom("question_words").select("question_id").where("word_id", "=", wordId),
      ),
    )
    .orderBy("a.answered_at", "desc")
    .limit(LAST)
    .execute();
  return answers.map(shown);
}

// A day's challenge, today's or an earlier one: how it stands for the one asking, and the ranking.
export async function dailyOverview(userId: number | null, day: string) {
  const ranked = db
    .selectFrom("runs as r")
    .innerJoin("users as u", "u.id", "r.user_id")
    .select([
      "r.id",
      "r.user_id",
      "u.username",
      "r.floor",
      "r.ended_at",
      "r.reached_at",
      // Higher up, then further with the enemy there, then in fewer questions, then earlier.
      sql<number>`row_number() OVER (
        ORDER BY r.floor DESC, r.enemy_hp, r.question_no, r.reached_at, r.id)`.as("rank"),
    ])
    .where("r.day", "=", day);
  const rows = await db
    .selectFrom(ranked.as("s"))
    .selectAll()
    .where((eb) => eb.or([eb("rank", "<=", RANKED), eb("user_id", "=", userId ?? 0)]))
    .orderBy("rank")
    .execute();
  const entries = rows.map((row) => ({
    rank: row.rank,
    name: row.username ?? `游客 ${row.user_id}`,
    floor: row.floor,
    ended: row.ended_at !== null || day !== dayOf(new Date()),
    reachedAt: row.reached_at.toISOString(),
    mine: row.user_id === userId,
  }));
  return {
    day,
    ranking: entries.filter((entry) => entry.rank <= RANKED),
    mine: entries.find((entry) => entry.mine) ?? null,
  };
}
