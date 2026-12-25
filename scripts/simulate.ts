// Lets a made-up learner play for weeks, to see what the choice of words, their review and the fight
// come to together:
//   node --env-file=.env scripts/simulate.ts [rarity] [library] [stories a day] [days]
// `rarity` is their level: the place by frequency around which they know every other word. It goes
// through the server's own code, on the database of .env, as someone who is deleted at the end, also
// after Ctrl+C. A day passes by moving everything they did back by one.
import { sql } from "kysely";
import { canUseSkill, costOf } from "../shared/battle.ts";
import { HERO_IDS, HEROES } from "../shared/cast.ts";
import { levelOf } from "../shared/level.ts";
import { markedWords, unmarked } from "../shared/question.ts";
import type { AskedQuestion } from "../shared/run.ts";
import { type Answer, Question } from "../shared/schemas.ts";
import { choose } from "../server/modules/auth/heroes.ts";
import { profileOf, upgrade } from "../server/modules/auth/profile.ts";
import { selectLibraries } from "../server/modules/libraries/service.ts";
import { rest, skill } from "../server/modules/runs/moves.ts";
import { answer, enter } from "../server/modules/runs/service.ts";
import { db } from "../server/platform/db.ts";

const [rarity = "4000", tag = "cet4", perDay = "40", days = "30"] = process.argv.slice(2);
const chance = (likely: number) => Math.random() < likely;

const words = await db.selectFrom("words").select(["text", "rank"]).execute();
const ranks = new Map(words.map(({ text, rank }) => [text.toLowerCase(), rank ?? 40_000]));

// What they really know of a word. Some they knew before, the rarer the fewer. The others they
// forget, more slowly each time they were just about to.
type Memory = { before: boolean; stability: number; last: number };
const memories = new Map<string, Memory>();
let day = 1;

function memoryOf(word: string) {
  const text = word.toLowerCase();
  let memory = memories.get(text);
  if (!memory) {
    const before = chance(1 / (1 + ((ranks.get(text) ?? 0) / Number(rarity)) ** 2.2));
    memory = { before, stability: 0, last: 0 };
    memories.set(text, memory);
  }
  return memory;
}
const likely = ({ stability, last }: Memory, on: number) =>
  stability === 0 ? 0 : 0.9 ** ((on - last) / stability);

// Whether they know it now. Being asked is what makes them learn it.
function recall(word: string) {
  const memory = memoryOf(word);
  if (memory.before) return true;
  const { stability, last } = memory;
  const knew = chance(likely(memory, day));
  if (stability === 0) memory.stability = 1.5;
  else if (knew) memory.stability *= 1 + 1.6 * Math.min(1, (day - last) / stability + 0.15);
  else memory.stability = Math.max(1, stability * 0.4);
  memory.last = day;
  return knew;
}

const asked = {
  all: 0,
  right: 0,
  first: 0,
  firstRight: 0,
  firstUnknown: 0,
  cloze: 0,
  translate: 0,
  spell: 0,
};
const seen = new Set<Memory>();

// Their answer, how long they looked, and how many stories' time it took.
async function respond(shown: AskedQuestion): Promise<{ given: Answer; ms: number; time: number }> {
  const kept = await db
    .selectFrom("questions")
    .select(["type", "content"])
    .where("id", "=", shown.id)
    .executeTakeFirstOrThrow();
  const { type, content } = Question.parse(kept);
  if (type === "cloze") {
    asked.cloze++;
    const four = markedWords(content.text);
    const unknown = four.filter((word) => !recall(word)).length;
    for (const word of four) seen.add(memoryOf(word));
    const [a = "", b = "", ...others] = four;
    const right = unknown < 2 || chance(0.4);
    return { given: { type, words: right ? four : [b, a, ...others] }, ms: 30_000, time: 2.5 };
  }
  const { text: word } = await db
    .selectFrom("question_words as qw")
    .innerJoin("words as w", "w.id", "qw.word_id")
    .select("w.text")
    .where("qw.question_id", "=", shown.id)
    .executeTakeFirstOrThrow();
  const memory = memoryOf(word);
  const knew = recall(word);
  if (type === "translation" && shown.type === "spelling") {
    asked.spell++;
    const right = markedWords(content.en)[0] ?? "";
    // Who knows the word but not how to write it is a letter off; some who don't see it in the
    // letters.
    const near = `${right.slice(0, -1)}${right.endsWith("x") ? "y" : "x"}`;
    const text = chance(knew ? 0.85 : 0.25) ? right : knew ? near : "wrong";
    return { given: { type: "spelling", text }, ms: 10_000, time: 1 };
  }
  if (type === "translation") {
    asked.translate++;
    const right = unmarked(content.en);
    // Who knows the word may still put the others in the wrong order; the others guess, one of four.
    const mixed = right.split(" ").toReversed().join(" ");
    const text = chance(knew ? 0.9 : 0.25) ? right : knew ? mixed : "wrong";
    return { given: { type, text }, ms: 18_000, time: 1.5 };
  }
  // Half of what they don't know they work out from the story.
  const right = chance(knew ? 0.97 : 0.5);
  if (!seen.has(memory)) {
    seen.add(memory);
    asked.first++;
    if (right) asked.firstRight++;
    if (!memory.before) asked.firstUnknown++;
  }
  const choice = right ? content.meaning : (content.distractors[0] ?? "");
  return { given: { type, choice }, ms: knew && chance(0.4) ? 1500 : 9000, time: 1 };
}

const stop = new AbortController();
for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => stop.abort());
const stopped = () => stop.signal.aborted;

const { id, username } = await db
  .insertInto("users")
  .values({ username: `simulated ${process.pid}`, password_hash: "-" })
  .returning(["id", "username"])
  .executeTakeFirstOrThrow();
const viewer = { id, username };
const percent = (part: number, whole: number) => `${Math.round((100 * part) / whole)}%`;
const table = [];
try {
  const library = await db
    .selectFrom("libraries")
    .select("id")
    .where("tag", "=", tag)
    .executeTakeFirstOrThrow();
  await selectLibraries(id, [library.id]);
  for (; day <= Number(days) && !stopped(); day++) {
    const before = { ...asked };
    let time = 0;
    while (time < Number(perDay) && !stopped()) {
      let run = await enter(viewer, false);
      const [blessing] = run.fight.offer?.choices ?? [];
      if (blessing) run = await rest(viewer, run.id, run.questionNo, { type: "take", blessing });
      if (canUseSkill(run.fight)) run = await skill(viewer, run.id, run.questionNo);
      if (!run.question) throw new Error(`Nothing is asked: ${run.stop ?? "?"}`);
      const { given, ms, time: took } = await respond(run.question);
      const { correct } = await answer(viewer, run.id, run.questionNo, given, ms);
      time += took;
      asked.all++;
      if (correct) asked.right++;
    }
    let me = await profileOf(viewer);
    // The next hero first, then strength with what is left.
    const next = HERO_IDS.find((hero) => !me.heroes.includes(hero));
    if (next && me.coins >= HEROES[next].price) me = await choose(viewer, next);
    for (;;) {
      const stat = me.levels.hp <= me.levels.attack ? "hp" : "attack";
      if (me.coins < costOf(me.levels[stat]) + (next ? HEROES[next].price / 2 : 0)) break;
      me = await upgrade(viewer, stat);
    }
    await sql`UPDATE user_words SET due_at = due_at - interval '1 day',
      last_review_at = last_review_at - interval '1 day' WHERE user_id = ${id}`.execute(db);
    await sql`UPDATE answers SET answered_at = answered_at - interval '1 day'
      WHERE user_id = ${id}`.execute(db);
    if (day < 4 || day % 7 === 0 || day === Number(days)) {
      table.push({
        天: day,
        答对: percent(asked.right - before.right, asked.all - before.all),
        新词: asked.first - before.first,
        待复习: me.due,
        最高层: me.bestFloor,
        等级: levelOf(me.exp).level,
        血量升了: me.levels.hp,
        攻击升了: me.levels.attack,
        角色: me.heroes.length,
      });
    }
  }
} finally {
  await db.deleteFrom("users").where("id", "=", id).execute();
  await db.destroy();
}
const kept = [...memories.values()].filter((m) => !m.before && likely(m, day) > 0.8).length;
console.log(
  `词频第 ${rarity} 位上下的词认识一半，背 ${tag}，每天花 ${perDay} 道猜词题的时间，玩了 ${day - 1} 天`,
);
console.table(table);
console.log(
  `一共 ${asked.all} 题，答对 ${percent(asked.right, asked.all)}，完形 ${percent(asked.cloze, asked.all)}，翻译 ${percent(asked.translate, asked.all)}，拼写 ${percent(asked.spell, asked.all)}`,
);
console.log(
  `猜词遇到 ${asked.first} 个新词：第一次答对 ${percent(asked.firstRight, asked.first)}，本来就不认识的占 ${percent(asked.firstUnknown, asked.first)}`,
);
console.log(`原来不认识、现在记得住的词：${kept} 个`);
