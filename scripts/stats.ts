// Who uses the site and how much, to notice when someone overdoes it:
//   ssh <server> docker exec wordtower node scripts/stats.ts
import { sql } from "kysely";
import { dayOf } from "../shared/day.ts";
import { db } from "../server/platform/db.ts";
import { env } from "../server/platform/env.ts";

// Days as the site has them, from six in the morning in Shanghai.
const day = (at: string) => sql.raw(`((${at} AT TIME ZONE 'UTC') + interval '2 hours')::date`);

const { rows: days } = await sql<Record<string, unknown>>`
  SELECT d::text AS "日子",
    (SELECT count(*) FROM users WHERE ${day("created_at")} = d AND username IS NOT NULL) AS "新账号",
    (SELECT count(*) FROM users WHERE ${day("created_at")} = d AND username IS NULL) AS "新游客",
    count(DISTINCT a.user_id) AS "来答题的人",
    count(a.no) AS "答题",
    round(100.0 * count(a.no) FILTER (WHERE a.correct) / nullif(count(a.no), 0)) || '%' AS "答对",
    (SELECT coalesce(sum(calls), 0) FROM model_usage m WHERE m.day = d) AS "模型批改",
    (SELECT coalesce(round(sum(credits)::numeric, 2), 0) FROM model_usage m WHERE m.day = d) AS "credits"
  FROM generate_series(${dayOf(new Date())}::date - 6, ${dayOf(new Date())}::date, '1 day') AS s(at)
  CROSS JOIN LATERAL (SELECT s.at::date AS d) x
  LEFT JOIN answers a ON ${day("a.answered_at")} = d
  GROUP BY d ORDER BY d`.execute(db);
console.log(`最近七天（模型每天最多 ${env.MODEL_CREDITS_A_DAY} credits）`);
console.table(days);

const { rows: people } = await sql<Record<string, unknown>>`
  SELECT coalesce(u.username, '游客 ' || u.id) AS "谁", count(*) AS "今天答题",
    (SELECT coalesce(sum(calls), 0) FROM model_usage m
      WHERE m.user_id = u.id AND m.day = ${dayOf(new Date())}) AS "模型批改",
    u.best_floor AS "最高层", u.exp AS "经验"
  FROM answers a JOIN users u ON u.id = a.user_id
  WHERE ${day("a.answered_at")} = ${dayOf(new Date())}
  GROUP BY u.id ORDER BY count(*) DESC LIMIT 15`.execute(db);
console.log("今天答题最多的人");
console.table(people);

const { rows: reports } = await sql<Record<string, unknown>>`
  SELECT f.question_id AS "题", w.text AS "词", f.report AS "说的问题",
    (SELECT bool_and(retired) FROM question_words r WHERE r.question_id = f.question_id) AS "已下架"
  FROM question_feedback f
  JOIN question_words qw USING (question_id) JOIN words w ON w.id = qw.word_id
  WHERE f.report IS NOT NULL ORDER BY f.updated_at DESC LIMIT 15`.execute(db);
console.log("最近报错的题");
console.table(reports);

const { rows: disliked } = await sql<Record<string, unknown>>`
  SELECT f.question_id AS "题",
    (SELECT string_agg(w.text, '、') FROM question_words qw JOIN words w ON w.id = qw.word_id
      WHERE qw.question_id = f.question_id) AS "词",
    round(avg(f.rating), 1) AS "平均几星", count(f.rating) AS "几个人打的"
  FROM question_feedback f GROUP BY f.question_id HAVING avg(f.rating) <= 3
  ORDER BY count(f.rating) DESC, avg(f.rating) LIMIT 15`.execute(db);
console.log("评分低的题");
console.table(disliked);

const { rows: messages } = await sql<{ at: string; who: string; text: string }>`
  SELECT to_char(m.created_at AT TIME ZONE 'Asia/Shanghai', 'MM-DD HH24:MI') AS at,
    coalesce(u.username, '游客 ' || u.id, '没登录的人') AS who, m.text
  FROM messages m LEFT JOIN users u ON u.id = m.user_id ORDER BY m.id DESC LIMIT 20`.execute(db);
console.log("最近的意见");
// In one line, whatever they put into it.
for (const { at, who, text } of messages) {
  console.log(`${at} ${who}：${text.replace(/\p{Cc}+/gu, " ")}`);
}
await db.destroy();
