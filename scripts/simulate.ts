// Lets a made-up learner play for weeks, to see what the choice of words, their review and the fight
// come to together:
//   node --env-file=.env scripts/simulate.ts [rarity] [library] [stories a day] [days] [plain]
// `rarity` is their level: the place by frequency around which they know every other word. With
// `plain` they look nothing up. It goes through the server's own code, on the database of .env, as
// someone who is deleted at the end, also after Ctrl+C. A day passes by moving everything they did
// back by one.
//
// Their memory is hidden from the server: it forgets as FSRS-7 has it, some words faster than others,
// while the server sees only their answers, of which some are guessed and some are slips.
import { sql } from "kysely";
import { DefaultScheduler, Rating } from "ts-fsrs";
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
import { lookUp, metWords } from "../server/modules/words/service.ts";
import { db } from "../server/platform/db.ts";

const [rarity = "4000", tag = "cet4", perDay = "40", days = "30", habits] = process.argv.slice(2);
// How often they look up a word they don't know while reading.
const LOOKS_UP = habits === "plain" ? 0 : 0.08;
const chance = (likely: number) => Math.random() < likely;

const words = await db.selectFrom("words").select(["text", "rank"]).execute();
const ranks = new Map(words.map(({ text, rank }) => [text.toLowerCase(), rank ?? 40_000]));

// What they really know of a word. Some they knew before, the rarer the fewer. The others are learned
// by being asked about, more or less easily.
const truth = await DefaultScheduler({ enableShortTerm: false });
const DAY = 86_400_000;
type Memory = {
  before: boolean;
  // Null until they are asked. Of those that stay longer than most, by `ease`, the days are shorter.
  card: ReturnType<typeof truth.newCard> | null;
  ease: number;
  last: number;
  at: number;
  asked: number;
};
const memories = new Map<string, Memory>();
let day = 1;

const spread = () =>
  Math.exp(
    0.5 * Math.sqrt(-2 * Math.log(1 - Math.random())) * Math.cos(2 * Math.PI * Math.random()),
  );

function memoryOf(word: string) {
  const text = word.toLowerCase();
  let memory = memories.get(text);
  if (!memory) {
    const before = chance(1 / (1 + ((ranks.get(text) ?? 0) / Number(rarity)) ** 2.2));
    const at = Date.parse("2026-01-01");
    memory = { before, card: null, ease: spread(), last: 0, at, asked: 0 };
    memories.set(text, memory);
  }
  return memory;
}
const likely = ({ before, card, last, ease }: Memory, on: number) =>
  before ? 1 : card ? truth.model.forgettingCurve(card, (on - last) / ease) : 0;

// Whether they know it now. Being asked, and told what it means, is what makes them learn it.
function recall(word: string) {
  const memory = memoryOf(word);
  memory.asked++;
  if (memory.before) return true;
  const knew = chance(likely(memory, day));
  if (memory.card) memory.at += ((day - memory.last) / memory.ease) * DAY;
  const now = new Date(memory.at);
  const card = memory.card ?? truth.newCard({ now });
  memory.card = truth.review({ card, grade: knew ? Rating.Good : Rating.Again, now }).card;
  memory.last = day;
  return knew;
}

const asked = {
  all: 0,
  known: 0,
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
  if (memory.before) asked.known++;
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
  // Nearly half of what they don't know they work out from the story.
  const right = chance(knew ? 0.97 : 0.45);
  if (!seen.has(memory)) {
    seen.add(memory);
    asked.first++;
    if (right) asked.firstRight++;
    if (!memory.before) asked.firstUnknown++;
  }
  const choice = right ? content.meaning : (content.distractors[0] ?? "");
  return { given: { type, choice }, ms: knew && chance(0.4) ? 1500 : 9000, time: 1 };
}

// One of the library's words that they don't know, or not any more, from the more common ones, as they
// stand in the stories.
function unknownWord() {
  for (;;) {
    const word = learning[Math.floor(Math.random() * learning.length)] ?? "";
    const rank = ranks.get(word.toLowerCase()) ?? 0;
    if (rank < 1.5 * Number(rarity) && !chance(likely(memoryOf(word), day))) return word;
  }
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
const learning: string[] = [];
const percent = (part: number, whole: number) => `${Math.round((100 * part) / whole)}%`;
const table = [];
const firm: Memory[] = [];
try {
  const library = await db
    .selectFrom("libraries")
    .select("id")
    .where("tag", "=", tag)
    .executeTakeFirstOrThrow();
  await selectLibraries(id, [library.id]);
  const texts = await db
    .selectFrom("library_words as lw")
    .innerJoin("words as w", "w.id", "lw.word_id")
    .select("w.text")
    .where("lw.library_id", "=", library.id)
    .execute();
  learning.push(...texts.map(({ text }) => text));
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
      if (chance(LOOKS_UP)) await lookUp(id, unknownWord(), run.question.id);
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
    await sql`UPDATE lookups SET looked_at = looked_at - interval '1 day'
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
  let last: { dueAt: string; id: number } | undefined;
  do {
    const page = await metWords(id, "firm", last);
    firm.push(...page.words.map(({ text }) => memoryOf(text)));
    last = page.more ? page.words.at(-1) : undefined;
  } while (last);
} finally {
  await db.deleteFrom("users").where("id", "=", id).execute();
  await db.destroy();
}
const learned = [...memories.values()].filter((memory) => !memory.before);
const before = [...memories.values()].filter((memory) => memory.before && memory.asked > 0);
const sum = (some: Memory[], of: (memory: Memory) => number) =>
  some.reduce((total, memory) => total + of(memory), 0);
const kept = (later: number) => Math.round(sum(learned, (memory) => likely(memory, day + later)));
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
console.log(
  `原来不认识、现在记得的词：${kept(0)} 个，一个月不复习还记得 ${kept(30)} 个；${percent(asked.known, asked.all)} 的题考的是本来就会的词`,
);
console.log(
  `判为已掌握的词 ${firm.length} 个，其中真正记得的占 ${percent(
    sum(firm, (memory) => likely(memory, day)),
    firm.length,
  )}；本来就会的词平均考 ${(sum(before, ({ asked: times }) => times) / before.length).toFixed(1)} 次`,
);
