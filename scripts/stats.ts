// Who uses the site and how much, whether they stay, and what they say about it:
//   ssh <server> docker exec wordtower node scripts/stats.ts
import { type RawBuilder, sql } from "kysely";
import { dayOf } from "../shared/day.ts";
import { db } from "../server/platform/db.ts";
import { env } from "../server/platform/env.ts";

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
  `最近七天（模型每天最多 ${env.MODEL_CREDITS_A_DAY} credits）`,
  sql`SELECT d::text AS "日子",
    count(DISTINCT a.user_id) AS "答题人数",
    count(a.no) AS "答题数",
    round(100.0 * count(a.no) FILTER (WHERE a.correct) / nullif(count(a.no), 0)) || '%' AS "正确率",
    (SELECT coalesce(sum(calls), 0) FROM model_usage m WHERE m.day = d) AS "模型批改",
    (SELECT coalesce(round(sum(credits)::numeric, 2), 0) FROM model_usage m WHERE m.day = d) AS "credits"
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

await show(
  "今日答题最多的用户",
  sql`SELECT coalesce(u.username, '游客 ' || u.id) AS "用户", count(*) AS "今日答题",
    (SELECT coalesce(sum(calls), 0) FROM model_usage m
      WHERE m.user_id = u.id AND m.day = ${today}) AS "模型批改",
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
