// Who uses the site and how much, whether they stay, and what they say about it:
//   ssh <server> docker exec wordtower node scripts/stats.ts
import { type RawBuilder, sql } from "kysely";
import { dayOf } from "../shared/day.ts";
import { db } from "../server/platform/db.ts";

const today = dayOf(new Date());
// Days as the site has them, from six in the morning in Shanghai.
const day = (at: string) => sql.raw(`((${at} AT TIME ZONE 'UTC') + interval '2 hours')::date`);
const WEEK = sql`generate_series(${today}::date - 6, ${today}::date, '1 day')`;

async function show(title: string, query: RawBuilder<Record<string, unknown>>) {
  const { rows } = await query.execute(db);
  if (rows.length === 0) console.log(`${title}：无`);
  else {
    console.log(title);
    console.table(rows);
  }
}

await show(
  "最近七天",
  sql`SELECT d::text AS "日子",
    count(DISTINCT a.user_id) AS "答题人数",
    count(a.no) AS "答题数",
    round(100.0 * count(a.no) FILTER (WHERE a.correct) / nullif(count(a.no), 0)) || '%' AS "正确率"
  FROM ${WEEK} AS s(at) CROSS JOIN LATERAL (SELECT s.at::date AS d) x
  LEFT JOIN answers a ON ${day("a.answered_at")} = d
  GROUP BY d ORDER BY d`,
);

await show(
  "每日新用户及留存",
  sql`SELECT ${day("u.created_at")}::text AS "日子", count(*) AS "新用户",
    count(*) FILTER (WHERE a.n > 0) AS "已答题",
    count(*) FILTER (WHERE a.n >= 10) AS "答满 10 题",
    count(*) FILTER (WHERE a.back) AS "次日后再次使用",
    count(u.username) AS "已注册"
  FROM users u CROSS JOIN LATERAL (
    SELECT count(*) AS n, bool_or(${day("answered_at")} > ${day("u.created_at")}) AS back
    FROM answers WHERE user_id = u.id) a
  WHERE ${day("u.created_at")} > ${today}::date - 7 GROUP BY 1 ORDER BY 1`,
);

// One use ends when nothing is answered for half an hour; those that go on still don't count.
await show(
  "最近七天每次使用的情况",
  sql`WITH a AS (
      SELECT user_id, answered_at, correct, events @> '[{"type": "fall"}]' AS fell,
        (answered_at - lag(answered_at) OVER w > interval '30 minutes') IS NOT FALSE AS starts
      FROM answers WHERE answered_at > now() - interval '7 days'
      WINDOW w AS (PARTITION BY user_id ORDER BY answered_at)),
    b AS (SELECT *, sum(starts::int) OVER (PARTITION BY user_id ORDER BY answered_at) AS use FROM a),
    c AS (SELECT count(*) AS n, extract(epoch FROM max(answered_at) - min(answered_at)) / 60 AS minutes,
        (array_agg(correct ORDER BY answered_at DESC))[1] AS correct,
        (array_agg(fell ORDER BY answered_at DESC))[1] AS fell
      FROM b GROUP BY user_id, use HAVING max(answered_at) < now() - interval '30 minutes')
    SELECT count(*) AS "次数",
      round(percentile_cont(0.5) WITHIN GROUP (ORDER BY n)::numeric) AS "题数中位数",
      round(percentile_cont(0.5) WITHIN GROUP (ORDER BY minutes)::numeric, 1) AS "分钟数中位数",
      round(100.0 * avg(fell::int)) || '%' AS "本局结束后离开",
      round(100.0 * avg((NOT correct AND NOT fell)::int)) || '%' AS "答错后中途离开",
      round(100.0 * avg((correct AND NOT fell)::int)) || '%' AS "答对后中途离开"
    FROM c HAVING count(*) > 0`,
);

await show(
  "今日答题最多的用户",
  sql`SELECT coalesce(u.username, '游客 ' || u.id) AS "用户", count(*) AS "今日答题",
    u.best_floor AS "最高层数", u.exp AS "经验"
  FROM answers a JOIN users u ON u.id = a.user_id
  WHERE ${day("a.answered_at")} = ${today}
  GROUP BY u.id ORDER BY count(*) DESC LIMIT 15`,
);

await show(
  "最近报错的题目",
  sql`SELECT f.question_id AS "题", w.text AS "词", f.report AS "问题说明",
    (SELECT bool_and(retired) FROM question_words r WHERE r.question_id = f.question_id) AS "已下架"
  FROM question_feedback f
  JOIN question_words qw USING (question_id) JOIN words w ON w.id = qw.word_id
  WHERE f.report IS NOT NULL ORDER BY f.updated_at DESC LIMIT 15`,
);

await show(
  "评分较低的题目",
  sql`SELECT f.question_id AS "题",
    (SELECT string_agg(w.text, '、') FROM question_words qw JOIN words w ON w.id = qw.word_id
      WHERE qw.question_id = f.question_id) AS "词",
    round(avg(f.rating), 1) AS "平均评分", count(f.rating) AS "评分人数"
  FROM question_feedback f GROUP BY f.question_id HAVING avg(f.rating) <= 3
  ORDER BY count(f.rating) DESC, avg(f.rating) LIMIT 15`,
);

const { rows: messages } = await sql<{ at: string; who: string; text: string }>`
  SELECT to_char(m.created_at AT TIME ZONE 'Asia/Shanghai', 'MM-DD HH24:MI') AS at,
    coalesce(u.username, '游客 ' || u.id, '未登录用户') AS who, m.text
  FROM messages m LEFT JOIN users u ON u.id = m.user_id ORDER BY m.id DESC LIMIT 20`.execute(db);
console.log(messages.length === 0 ? "最近的反馈：无" : "最近的反馈");
// In one line, whatever they put into it.
for (const { at, who, text } of messages) {
  console.log(`${at} ${who}：${text.replace(/\p{Cc}+/gu, " ")}`);
}
await db.destroy();
