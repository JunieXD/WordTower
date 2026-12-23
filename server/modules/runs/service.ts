import { type Selectable, sql } from "kysely";
import { jsonArrayFrom } from "kysely/helpers/postgres";
import { DatabaseError } from "pg";
import { z } from "zod";
import type { Runs } from "../../../db/types.ts";
import {
  EVEN,
  EXP,
  FEWEST_WORDS,
  type Fighter,
  fighterOf,
  NO_LUCK,
  resolve,
  startOf,
} from "../../../shared/battle.ts";
import { dayOf } from "../../../shared/day.ts";
import { LEVEL_COINS, levelOf } from "../../../shared/level.ts";
import { markedWords } from "../../../shared/question.ts";
import type { AnswerResult, AskedQuestion, RunView, Solution } from "../../../shared/run.ts";
import { type Answer, BattleEvent, Given, Question } from "../../../shared/schemas.ts";
import { db, type Executor } from "../../platform/db.ts";
import { AppError } from "../../platform/errors.ts";
import type { Viewer } from "../../platform/http.ts";
import { LlmError } from "../../platform/llm.ts";
import { log } from "../../platform/log.ts";
import { mayTranslate, stopFor, stopped } from "../limits/service.ts";
import { moveReach, remember } from "../memory/service.ts";
import { dailyQuestion, metQuestion, nextQuestion } from "../questions/select.ts";
import { judge, type Kept, type Verdict } from "./judge.ts";

type Run = Selectable<Runs>;

// Chance, kept in one place so a test can take it out.
const { random } = Math;

function shuffled<T>(list: T[]) {
  const items = [...list];
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    const [a, b] = [items[i], items[j]];
    if (a !== undefined && b !== undefined) [items[i], items[j]] = [b, a];
  }
  return items;
}

async function questionById(executor: Executor, id: number): Promise<Kept> {
  const question = await executor
    .selectFrom("questions as q")
    .select((eb) => [
      "q.type",
      "q.content",
      jsonArrayFrom(
        eb
          .selectFrom("question_words as qw")
          .innerJoin("words as w", "w.id", "qw.word_id")
          .select((w) => [
            "w.id",
            "w.text",
            "w.phonetic",
            w
              .selectFrom("word_forms as f")
              .select(({ fn }) =>
                fn.coalesce(fn.jsonAgg("f.form"), sql<string[]>`'[]'`).as("forms"),
              )
              .whereRef("f.word_id", "=", "w.id")
              .as("forms"),
          ])
          .whereRef("qw.question_id", "=", "q.id")
          .orderBy("w.id"),
      ).as("words"),
    ])
    .where("q.id", "=", id)
    .executeTakeFirstOrThrow();
  return {
    ...Question.parse(question),
    id,
    words: question.words.map((word) => ({ ...word, forms: word.forms ?? [] })),
  };
}

function asked(question: Kept): AskedQuestion {
  const { id, words } = question;
  const { text: word = "", phonetic = "" } = words[0] ?? {};
  switch (question.type) {
    case "context": {
      const { story, meaning, distractors } = question.content;
      const options = shuffled([meaning, ...distractors]);
      return { id, type: "context", word, phonetic, story, options };
    }
    case "cloze": {
      const { text } = question.content;
      let n = 0;
      const blanked = text.replace(/\[\[.+?\]\]/g, () => `[[${++n}]]`);
      return { id, type: "cloze", text: blanked, options: shuffled(markedWords(text)) };
    }
    case "translation":
      return { id, type: "translation", word, phonetic, zh: question.content.zh };
  }
}

function solutionOf(question: Kept): Solution {
  const word = question.words[0]?.text ?? "";
  switch (question.type) {
    case "context": {
      const { meaning, why } = question.content;
      return { type: "context", word, meaning, why };
    }
    case "cloze":
      return { type: "cloze", ...question.content };
    case "translation":
      return { type: "translation", word, en: question.content.en };
  }
}

async function fighterFor(
  executor: Executor,
  userId: number,
  daily: boolean,
  lock = false,
): Promise<Fighter> {
  const levels = await executor
    .selectFrom("users")
    .select(["hp_level as hp", "attack_level as attack", "crit_level as crit"])
    .where("id", "=", userId)
    .$if(lock, (qb) => qb.forUpdate())
    .executeTakeFirstOrThrow();
  return daily ? EVEN : fighterOf(levels);
}

async function viewOf(run: Run, viewer: Viewer): Promise<RunView> {
  const ended = run.ended_at !== null;
  const stop = ended ? null : await stopFor(viewer);
  const [fighter, question] = await Promise.all([
    fighterFor(db, viewer.id, run.day !== null),
    ended || stop ? null : questionById(db, run.question_id),
  ]);
  return {
    id: run.id,
    day: run.day,
    floor: run.floor,
    hp: run.hp,
    maxHp: fighter.maxHp,
    attack: fighter.attack,
    enemyHp: run.enemy_hp,
    enemyMaxHp: run.enemy_max_hp,
    enemyAttack: run.enemy_attack,
    questionNo: run.question_no,
    exp: run.exp,
    coins: run.coins,
    ended,
    stop,
    question: question && asked(question),
  };
}

// The next question of a run. `translate`: whether the model may be asked to mark one.
function questionFor(
  trx: Executor,
  userId: number,
  day: string | null,
  floor: number,
  no: number,
  translate: boolean,
) {
  return day === null
    ? nextQuestion(trx, userId, translate, random)
    : dailyQuestion(trx, day, floor, no, random);
}

async function openRun(executor: Executor, userId: number, day: string | null) {
  const query = executor.selectFrom("runs").selectAll().where("user_id", "=", userId);
  return day === null
    ? query.where("day", "is", null).where("ended_at", "is", null).executeTakeFirst()
    : query.where("day", "=", day).executeTakeFirst();
}

async function assertWords(userId: number) {
  const { rows } = await sql<{ chosen: number; askable: number }>`
    SELECT
      (SELECT count(*) FROM user_libraries WHERE user_id = ${userId}) AS chosen,
      (SELECT count(DISTINCT word_id) FROM (
        SELECT lw.word_id FROM user_libraries ul JOIN library_words lw USING (library_id)
        WHERE ul.user_id = ${userId} AND EXISTS (
          SELECT 1 FROM question_words qw
          WHERE qw.word_id = lw.word_id AND qw.type = 'context' AND NOT qw.retired)
        -- A library has a word once, and nobody learns from 60 of them: that many rows tell.
        LIMIT ${60 * FEWEST_WORDS}) s) AS askable`.execute(db);
  const { chosen, askable } = rows[0] ?? { chosen: 0, askable: 0 };
  if (chosen === 0) throw new AppError(409, "nothing_selected", "先选一个要背的词库");
  if (askable < FEWEST_WORDS) {
    throw new AppError(
      409,
      "too_few_words",
      `选中的词库里有题的词只有 ${askable} 个，至少要 ${FEWEST_WORDS} 个。再加一些词，或者加选一个内置词库`,
    );
  }
}

// Goes on with the run that is open, or starts one.
export async function enter(viewer: Viewer, daily: boolean): Promise<RunView> {
  const { id: userId } = viewer;
  if (daily && viewer.username === null) {
    throw new AppError(403, "account_needed", "建个账号就能参加每日挑战，进度都会留着");
  }
  const day = daily ? dayOf(new Date()) : null;
  const open = await openRun(db, userId, day);
  if (open?.ended_at) throw new AppError(409, "day_done", "今天的每日挑战已经结束，明天再来");
  if (open) return viewOf(open, viewer);

  const stop = await stopFor(viewer);
  if (stop) throw stopped(stop);
  if (!daily) await assertWords(userId);

  const translate = !daily && (await mayTranslate(viewer));
  try {
    const run = await db.transaction().execute(async (trx) => {
      const fighter = await fighterFor(trx, userId, daily, true);
      const start = startOf(fighter, daily ? NO_LUCK : random);
      const question_id = await questionFor(trx, userId, day, 1, 1, translate);
      if (question_id === null) throw new Error("There are words but no question");
      return trx
        .insertInto("runs")
        .values({
          user_id: userId,
          day,
          question_id,
          hp: start.hp,
          enemy_hp: start.enemyHp,
          enemy_max_hp: start.enemyMaxHp,
          enemy_attack: start.enemyAttack,
        })
        .returningAll()
        .executeTakeFirstOrThrow();
    });
    return await viewOf(run, viewer);
  } catch (error) {
    // Started twice at once: both go on with the one that made it.
    if (!(error instanceof DatabaseError) || !error.constraint?.startsWith("runs_one_"))
      throw error;
    const run = await openRun(db, userId, day);
    if (!run) throw error;
    return viewOf(run, viewer);
  }
}

async function ownRun(executor: Executor, userId: number, runId: number, lock = false) {
  const run = await executor
    .selectFrom("runs")
    .selectAll()
    .where("id", "=", runId)
    .where("user_id", "=", userId)
    .$if(lock, (qb) => qb.forUpdate())
    .executeTakeFirst();
  if (!run) throw new AppError(404, "not_found", "没有这一局");
  return run;
}

// What an answer already given did, for a request that is sent again because its response got lost.
async function sameAgain(run: Run, no: number, viewer: Viewer): Promise<AnswerResult> {
  const before = await db
    .selectFrom("answers")
    .selectAll()
    .where("run_id", "=", run.id)
    .where("no", "=", no)
    .executeTakeFirst();
  if (!before) throw new AppError(409, "question_changed", "这道题在别处答过了，接着往下答");
  const [question, view] = await Promise.all([
    questionById(db, before.question_id),
    viewOf(run, viewer),
  ]);
  return {
    no,
    correct: before.correct,
    given: Given.parse(before.given),
    solution: solutionOf(question),
    events: z.array(BattleEvent).parse(before.events),
    run: view,
  };
}

// The model can't mark this one now. Nobody has to wait for it: another question takes its place.
async function askOther(run: Run): Promise<never> {
  const other =
    (await nextQuestion(db, run.user_id, false, random)) ?? (await metQuestion(db, run.user_id));
  if (other !== null) {
    await db
      .updateTable("runs")
      .set({ question_id: other })
      .where("id", "=", run.id)
      .where("question_no", "=", run.question_no)
      .where("question_id", "=", run.question_id)
      .execute();
  }
  throw new AppError(503, "question_replaced", "批改的老师忙不过来，这题不算，换一道");
}

// The answers being marked, by run and question. One that is sent several times is marked once.
const marking = new Map<string, Promise<Verdict>>();

function judgeOnce(run: Run, ...args: Parameters<typeof judge>) {
  const key = `${run.id} ${run.question_no} ${run.question_id}`;
  let verdict = marking.get(key);
  if (!verdict) {
    verdict = judge(...args).finally(() => marking.delete(key));
    marking.set(key, verdict);
  }
  return verdict;
}

// Answers question `no` of the run, `ms` after seeing it.
export async function answer(
  viewer: Viewer,
  runId: number,
  no: number,
  given: Answer,
  ms: number | undefined,
): Promise<AnswerResult> {
  const { id: userId } = viewer;
  const before = await ownRun(db, userId, runId);
  const daily = before.day !== null;
  if (before.ended_at || before.question_no !== no) return sameAgain(before, no, viewer);
  if (daily && before.day !== dayOf(new Date())) {
    throw new AppError(409, "day_over", "早上 6 点换题了，这是今天的挑战");
  }
  const stop = await stopFor(viewer);
  if (stop) throw stopped(stop);

  const question = await questionById(db, before.question_id);
  // Outside the transaction: marking a translation asks the model.
  const verdict = await judgeOnce(before, viewer, question, given, ms).catch((error: unknown) => {
    if (!(error instanceof LlmError)) throw error;
    log("warn", "Translation not marked", { error });
    return askOther(before);
  });
  const translate = !daily && (await mayTranslate(viewer));

  const now = new Date();
  const luck = daily ? NO_LUCK : random;
  const done = await db.transaction().execute(async (trx) => {
    // The person before the run, as when they buy strength (auth/profile.ts): the other way round
    // the two could each wait for the other.
    const fighter = await fighterFor(trx, userId, daily, true);
    const run = await ownRun(trx, userId, runId, true);
    // Answered in another tab in the meantime, or given another question.
    if (run.ended_at || run.question_no !== no || run.question_id !== question.id) return null;
    const { after, events } = resolve(
      {
        floor: run.floor,
        hp: run.hp,
        enemyHp: run.enemy_hp,
        enemyMaxHp: run.enemy_max_hp,
        enemyAttack: run.enemy_attack,
      },
      verdict.correct,
      fighter,
      luck,
    );

    const exp = verdict.correct ? EXP[question.type] : 0;
    let coins = 0;
    for (const event of events) if (event.type === "enemy_falls") ({ coins } = event);
    const user = await trx
      .updateTable("users")
      .set((eb) => ({
        exp: eb("exp", "+", exp),
        coins: eb("coins", "+", coins),
        ...(!daily && {
          best_floor: eb.fn<number>("greatest", ["best_floor", eb.val(after.floor)]),
        }),
      }))
      .where("id", "=", userId)
      .returning("exp")
      .executeTakeFirstOrThrow();
    const { level } = levelOf(user.exp);
    if (level > levelOf(user.exp - exp).level) {
      events.push({ type: "level_up", level, coins: LEVEL_COINS });
      coins += LEVEL_COINS;
      await trx
        .updateTable("users")
        .set((eb) => ({ coins: eb("coins", "+", LEVEL_COINS) }))
        .where("id", "=", userId)
        .execute();
    }

    await trx
      .insertInto("answers")
      .values({
        run_id: run.id,
        no,
        user_id: userId,
        question_id: question.id,
        floor: run.floor,
        correct: verdict.correct,
        given: JSON.stringify(verdict.given),
        events: JSON.stringify(events),
        answered_at: now,
      })
      .execute();
    const fresh = await remember(trx, userId, verdict.recalls, now);
    // The daily challenge picks words of its own, and a cloze gets two wrong by mixing them up.
    if (!daily && question.type === "context")
      for (const { how } of fresh) await moveReach(trx, userId, how);

    const climbed = after.floor > run.floor;
    const ended = after.hp === 0;
    const floorNo = climbed ? 1 : run.floor_question_no + 1;
    // A run goes on whatever happens to its libraries, with the same question if need be.
    const next = ended
      ? question.id
      : ((await questionFor(trx, userId, run.day, after.floor, floorNo, translate)) ??
        (await metQuestion(trx, userId)) ??
        question.id);
    const updated = await trx
      .updateTable("runs")
      .set({
        floor: after.floor,
        hp: after.hp,
        enemy_hp: after.enemyHp,
        enemy_max_hp: after.enemyMaxHp,
        enemy_attack: after.enemyAttack,
        question_id: next,
        question_no: no + 1,
        floor_question_no: floorNo,
        exp: run.exp + exp,
        coins: run.coins + coins,
        ...(climbed && { reached_at: now }),
        ...(ended && { ended_at: now }),
      })
      .where("id", "=", run.id)
      .returningAll()
      .executeTakeFirstOrThrow();
    return { events, updated };
  });
  if (!done) return sameAgain(await ownRun(db, userId, runId), no, viewer);

  return {
    no,
    correct: verdict.correct,
    given: verdict.given,
    solution: solutionOf(question),
    events: done.events,
    run: await viewOf(done.updated, viewer),
  };
}
