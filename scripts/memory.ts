// How well the memory model knows the people who learn here, and what else their answers tell about
// words and questions:
//   ssh <server> docker exec wordtower node scripts/memory.ts
// With `export` it writes every review, without names, as the optimizers of FSRS read them, to fit the
// model to once there are some thousands (docs/development.md):
//   ssh <server> docker exec wordtower node scripts/memory.ts export > revlog.csv
import { type RawBuilder, sql } from "kysely";
import { levelFrom } from "../server/modules/memory/level.ts";
import {
  chanceNow,
  gradeOf,
  type Recall,
  SIGHTS,
  sightsOf,
} from "../server/modules/memory/service.ts";
import { db } from "../server/platform/db.ts";

const KIND = sql`CASE a.given->>'type' WHEN 'context' THEN '语境猜词' WHEN 'cloze' THEN '完形填空'
  WHEN 'spelling' THEN '单词拼写' ELSE '句子翻译' END`;
// Whether they knew it; the word right in a sentence that is wrong counts, too.
const KNEW = sql`(r.how <> 'wrong')::int`;
const REVIEWS = sql`reviews r JOIN answers a USING (run_id, no)`;
const share = (part: number, whole: number) => `${Math.round((100 * part) / whole)}%`;
const percent = (part: RawBuilder<unknown>) => sql`round(100 * (${part})::numeric) || '%'`;

async function show(title: string, query: RawBuilder<Record<string, unknown>>) {
  const { rows } = await query.execute(db);
  console.log(rows.length === 0 ? `\n${title}：暂无数据` : `\n${title}`);
  if (rows.length > 0) console.table(rows);
}

// A word they look up although they have met it, and not within the hour, they had forgotten: that is a
// review, too, as it is for the server (lookedUpAgain in server/modules/memory/service.ts).
async function exportReviews() {
  const { rows } = await sql<{
    card: string;
    how: Recall["how"] | null;
    first: boolean;
    knew: number;
    at: Date;
    ms: number;
  }>`
    SELECT a.user_id || '-' || r.word_id AS card, r.how, r.days IS NULL AS first,
      CASE WHEN r.days IS NULL THEN coalesce(r.expected, 0) ELSE 0 END AS knew,
      a.answered_at AS at, coalesce(a.ms, 0) AS ms
    FROM ${REVIEWS}
    UNION ALL
    SELECT l.user_id || '-' || l.word_id, NULL, false, 0, l.looked_at, 0 FROM lookups l
    ORDER BY card, at`.execute(db);
  console.log("card_id,review_time,review_rating,review_state,review_duration");
  let last = { card: "", time: 0 };
  for (const { card, how, first, knew, at, ms } of rows) {
    const time = at.getTime();
    if (how === null && (card !== last.card || time - last.time < 3_600_000)) continue;
    console.log(`${card},${time},${gradeOf(how ?? "wrong", knew)},${first ? 0 : 2},${ms}`);
    last = { card, time };
  }
}

// Whether people get the words right that they haven't met as often as their level says: every first
// sight is held against what the ones before it led to expect. Where they hardly know any, the right
// answers are guesses.
async function showLevels() {
  const users = await db
    .selectFrom("answers")
    .select("user_id")
    .distinct()
    .orderBy("user_id")
    .execute();
  const bins = [0.6, 0.7, 0.8, 0.9, 1].map((below) => ({
    below,
    sights: 0,
    expected: 0,
    right: 0,
  }));
  for (const { user_id } of users) {
    const sights = (await sightsOf(db, user_id, 100_000)).reverse();
    for (const [i, { rank, how }] of sights.entries()) {
      const expected = levelFrom(sights.slice(Math.max(0, i - SIGHTS), i)).right(rank);
      const bin = bins.find(({ below }) => expected < below);
      if (!bin || how === "partly") continue;
      bin.sights++;
      bin.expected += expected;
      if (how !== "wrong") bin.right++;
    }
  }
  console.log("\n水平判断是否准确：首次遇到的单词，“预计答对”应与“实际答对”接近");
  console.table(
    bins
      .filter(({ sights }) => sights > 0)
      .map(({ below, sights, expected, right }) => ({
        预计: `低于 ${share(below, 1)}`,
        次数: sights,
        预计答对: share(expected, sights),
        实际答对: share(right, sights),
      })),
  );
}

// What all the questions have come to: how many words someone is likely to know by now that they
// didn't know, which is certain only of those they were wrong about once. Answers from before reviews
// were kept, which have no time, don't count: of those only the first about each word are there.
async function showProgress() {
  const { rows: people } = await sql<{ id: number; answers: number; days: number }>`
    SELECT a.user_id AS id, count(DISTINCT (run_id, no)) AS answers,
      count(DISTINCT a.answered_at::date) AS days
    FROM ${REVIEWS} WHERE a.ms IS NOT NULL
    GROUP BY a.user_id HAVING count(DISTINCT (run_id, no)) >= 50
    ORDER BY answers DESC LIMIT 15`.execute(db);
  const words = await db
    .selectFrom("user_words as uw")
    .selectAll("uw")
    .select(
      sql<boolean | null>`(SELECT bool_or(r.how = 'wrong') FROM ${REVIEWS}
        WHERE a.user_id = uw.user_id AND r.word_id = uw.word_id AND a.ms IS NOT NULL)`.as("wrong"),
    )
    .execute();
  const now = new Date();
  console.log("\n学习效率（开始记录后作答满 50 题的用户，按题数排列）");
  console.table(
    people.map(({ id, answers, days }) => {
      const met = words.filter((row) => row.user_id === id && row.wrong !== null);
      const wrong = met.filter((row) => row.wrong);
      const learned = wrong.reduce((sum, row) => sum + chanceNow(row, now), 0);
      return {
        学习天数: days,
        作答题数: answers,
        考过的单词: met.length,
        曾经答错: wrong.length,
        其中估计现在记得: Math.round(learned),
        每百题学会: ((100 * learned) / answers).toFixed(1),
      };
    }),
  );
}

async function report() {
  await show(
    "复习记录",
    sql`SELECT count(*) AS "次数", count(DISTINCT a.user_id) AS "用户",
      count(DISTINCT r.word_id) AS "单词", min(a.answered_at)::date::text AS "开始日期",
      count(*) FILTER (WHERE r.days IS NULL) AS "其中首次遇到" FROM ${REVIEWS}`,
  );
  await show(
    "模型预测是否准确：“预计记得”应与“实际答对”接近（按单词计）",
    sql`SELECT bin AS "预计记得的概率", count(*) AS "次数", ${percent(sql`avg(expected)`)} AS "预计记得",
      ${percent(sql`avg(knew)`)} AS "实际答对"
    FROM (SELECT r.expected, ${KNEW} AS knew, CASE
        WHEN r.expected < 0.5 THEN '1. 低于 50%' WHEN r.expected < 0.7 THEN '2. 50% 到 70%'
        WHEN r.expected < 0.8 THEN '3. 70% 到 80%' WHEN r.expected < 0.9 THEN '4. 80% 到 90%'
        WHEN r.expected < 0.95 THEN '5. 90% 到 95%' ELSE '6. 95% 以上' END AS bin
      FROM ${REVIEWS} WHERE r.days IS NOT NULL) b GROUP BY bin ORDER BY bin`,
  );
  await showLevels();
  await show(
    "首次就答对的单词：判断为早已认识的，再次考查时应几乎全部答对",
    sql`SELECT bin AS "判断早已认识的可能性", count(*) AS "单词", count(again) AS "再次考查",
      ${percent(sql`avg(again)`)} AS "再次答对"
    FROM (SELECT CASE WHEN r.expected < 0.5 THEN '1. 低于 50%' WHEN r.expected < 0.7 THEN '2. 50% 到 70%'
        WHEN r.expected < 0.9 THEN '3. 70% 到 90%' ELSE '4. 90% 以上' END AS bin,
        (SELECT (later.how <> 'wrong')::int FROM reviews later JOIN answers b USING (run_id, no)
          WHERE b.user_id = a.user_id AND later.word_id = r.word_id AND b.answered_at > a.answered_at
          ORDER BY b.answered_at LIMIT 1) AS again
      FROM ${REVIEWS} WHERE r.days IS NULL AND r.how <> 'wrong' AND r.expected IS NOT NULL) b
    GROUP BY bin ORDER BY bin`,
  );
  // Of a cloze each of the four words counts, but it is one question. The guesses are those that are right
  // where the model expects nothing: with few of them it says nothing.
  await show(
    "各题型",
    sql`SELECT kind AS "题型", questions AS "题数", seconds AS "用时中位数（秒）", words AS "考查单词次数",
      knew AS "单词答对", expected AS "预计记得", guessed AS "估计靠猜答对"
    FROM (SELECT ${KIND} AS kind, count(*) AS questions,
        round((percentile_cont(0.5) WITHIN GROUP (ORDER BY a.ms) / 1000)::numeric, 1) AS seconds
      FROM answers a WHERE EXISTS (
        SELECT 1 FROM reviews r WHERE r.run_id = a.run_id AND r.no = a.no) GROUP BY 1) q
    JOIN (SELECT ${KIND} AS kind, count(*) AS words, ${percent(sql`avg(${KNEW})`)} AS knew,
        ${percent(sql`avg(r.expected) FILTER (WHERE r.days IS NOT NULL)`)} AS expected,
        CASE WHEN count(r.days) >= 1000 THEN
          ${percent(sql`greatest(0, regr_intercept(${KNEW}, r.expected) FILTER (WHERE r.days IS NOT NULL))`)}
          ELSE '数据不足' END AS guessed
      FROM ${REVIEWS} GROUP BY 1) w USING (kind) ORDER BY questions DESC`,
  );
  await show(
    "首次遇到的单词，按词频",
    sql`SELECT CASE WHEN w.rank <= 1000 THEN '1. 前 1000' WHEN w.rank <= 3000 THEN '2. 1000 到 3000'
        WHEN w.rank <= 6000 THEN '3. 3000 到 6000' WHEN w.rank <= 12000 THEN '4. 6000 到 12000'
        ELSE '5. 更少见' END AS "词频", count(*) AS "次数", ${percent(sql`avg(${KNEW})`)} AS "答对",
      ${percent(sql`avg((r.how = 'known')::int)`)} AS "一看就会"
    FROM ${REVIEWS} JOIN words w ON w.id = r.word_id WHERE r.days IS NULL GROUP BY 1 ORDER BY 1`,
  );
  await show(
    "最容易答错的单词（至少考过 5 次）",
    sql`SELECT w.text AS "单词", count(*) AS "次数", ${percent(sql`avg(1 - ${KNEW})`)} AS "答错",
      count(DISTINCT a.user_id) AS "用户"
    FROM ${REVIEWS} JOIN words w ON w.id = r.word_id GROUP BY w.id HAVING count(*) >= 5
    ORDER BY avg(1 - ${KNEW}) DESC, count(*) DESC LIMIT 15`,
  );
  await show(
    "查得最多的单词",
    sql`SELECT w.text AS "单词", count(*) AS "次数", count(DISTINCT l.user_id) AS "用户"
    FROM lookups l JOIN words w ON w.id = l.word_id GROUP BY w.id ORDER BY 2 DESC, 1 LIMIT 15`,
  );
  await show(
    "查词最多的题目，可能过难",
    sql`SELECT l.question_id AS "题",
      (SELECT string_agg(w.text, '、') FROM question_words qw JOIN words w ON w.id = qw.word_id
        WHERE qw.question_id = l.question_id) AS "考查的单词",
      count(*) AS "查词次数", count(DISTINCT l.user_id) AS "用户"
    FROM lookups l GROUP BY 1 HAVING count(*) >= 3 ORDER BY count(*) DESC LIMIT 15`,
  );
  await showProgress();
}

await (process.argv[2] === "export" ? exportReviews() : report());
await db.destroy();
