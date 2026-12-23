import { type Selectable, sql } from "kysely";
import { jsonArrayFrom } from "kysely/helpers/postgres";
import { DatabaseError } from "pg";
import { z } from "zod";
import type { Runs } from "../../../db/types.ts";
import {
  DAILY,
  FEWEST_WORDS,
  type Fighter,
  questionTypeFor,
  resolve,
  startOf,
} from "../../../shared/battle.ts";
import { dayOf } from "../../../shared/day.ts";
import { markedWords } from "../../../shared/question.ts";
import type { AnswerResult, AskedQuestion, RunView, Solution } from "../../../shared/run.ts";
import { type Answer, BattleEvent, Given, Question } from "../../../shared/schemas.ts";
import { db, type Executor } from "../../platform/db.ts";
import { AppError } from "../../platform/errors.ts";
import { remember } from "../memory/service.ts";
import { dailyQuestion, metQuestion, nextQuestion } from "../questions/select.ts";
import { commentOn, judge, type Kept } from "./judge.ts";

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

async function fighterOf(executor: Executor, userId: number, daily: boolean): Promise<Fighter> {
  if (daily) return { attack: DAILY.attack, maxHp: DAILY.maxHp, crit: 0 };
  return executor
    .selectFrom("users")
    .select(["attack", "max_hp as maxHp", "crit"])
    .where("id", "=", userId)
    .executeTakeFirstOrThrow();
}

async function viewOf(executor: Executor, run: Run, fighter: Fighter): Promise<RunView> {
  const ended = run.ended_at !== null;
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
    question: ended ? null : asked(await questionById(executor, run.question_id)),
  };
}

const nothingToAsk = () =>
  new AppError(
    409,
    "no_questions",
    "选中的词还没有题目。新词库的题正在准备，过几分钟再来，或者先选一个内置词库",
  );

function questionFor(trx: Executor, userId: number, day: string | null, floor: number, no: number) {
  const type = questionTypeFor(floor, random);
  return day === null
    ? nextQuestion(trx, userId, type, random)
    : dailyQuestion(trx, day, floor, no, type, random);
}

async function openRun(executor: Executor, userId: number, day: string | null) {
  const query = executor.selectFrom("runs").selectAll().where("user_id", "=", userId);
  return day === null
    ? query.where("day", "is", null).where("ended_at", "is", null).executeTakeFirst()
    : query.where("day", "=", day).executeTakeFirst();
}

// Goes on with the run that is open, or starts one.
export async function enter(userId: number, daily: boolean): Promise<RunView> {
  const day = daily ? dayOf(new Date()) : null;
  const fighter = await fighterOf(db, userId, daily);
  const open = await openRun(db, userId, day);
  if (open?.ended_at) throw new AppError(409, "day_done", "今天的每日挑战已经结束，明天再来");
  if (open) return viewOf(db, open, fighter);

  if (!daily) {
    // A library has a word once, and nobody learns from 60 of them: that many rows tell.
    const { rows } = await sql<{ words: number }>`
      SELECT count(DISTINCT word_id) AS words FROM (
        SELECT lw.word_id FROM user_libraries ul JOIN library_words lw USING (library_id)
        WHERE ul.user_id = ${userId} LIMIT ${60 * FEWEST_WORDS}) s`.execute(db);
    const words = rows[0]?.words ?? 0;
    if (words === 0) throw new AppError(409, "nothing_selected", "先选一个要背的词库");
    if (words < FEWEST_WORDS) {
      throw new AppError(
        409,
        "too_few_words",
        `选中的词库只有 ${words} 个词，至少要 ${FEWEST_WORDS} 个`,
      );
    }
  }

  const start = startOf(fighter, daily, random);
  try {
    const run = await db.transaction().execute(async (trx) => {
      const question_id = await questionFor(trx, userId, day, 1, 1);
      if (question_id === null) throw nothingToAsk();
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
    return await viewOf(db, run, fighter);
  } catch (error) {
    // Started twice at once: both go on with the one that made it.
    if (!(error instanceof DatabaseError) || !error.constraint?.startsWith("runs_one_"))
      throw error;
    const run = await openRun(db, userId, day);
    if (!run) throw error;
    return viewOf(db, run, fighter);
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
async function sameAgain(run: Run, no: number, fighter: Fighter): Promise<AnswerResult> {
  const before = await db
    .selectFrom("answers")
    .selectAll()
    .where("run_id", "=", run.id)
    .where("no", "=", no)
    .executeTakeFirst();
  if (!before) throw new AppError(409, "question_changed", "这道题在别处答过了，接着往下答");
  const [question, view] = await Promise.all([
    questionById(db, before.question_id),
    viewOf(db, run, fighter),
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

// Answers question `no` of the run.
export async function answer(
  userId: number,
  runId: number,
  no: number,
  given: Answer,
): Promise<AnswerResult> {
  const before = await ownRun(db, userId, runId);
  const daily = before.day !== null;
  const fighter = await fighterOf(db, userId, daily);
  if (before.ended_at || before.question_no !== no) return sameAgain(before, no, fighter);
  if (daily && before.day !== dayOf(new Date())) {
    throw new AppError(409, "day_over", "早上 6 点换题了，这是今天的挑战");
  }

  const question = await questionById(db, before.question_id);
  // Outside the transaction: marking a translation asks the model.
  const verdict = await judge(userId, question, given);

  const now = new Date();
  const done = await db.transaction().execute(async (trx) => {
    const run = await ownRun(trx, userId, runId, true);
    // Answered in another tab in the meantime.
    if (run.ended_at || run.question_no !== no) return null;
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
      daily,
      random,
    );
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
    if (verdict.words.length > 0) await remember(trx, userId, verdict.words, now);

    const climbed = after.floor > run.floor;
    const ended = after.hp === 0;
    let exp = 0;
    let coins = 0;
    for (const event of events) if (event.type === "enemy_falls") ({ exp, coins } = event);
    if (!daily) {
      await trx
        .updateTable("users")
        .set((eb) => ({
          exp: eb("exp", "+", exp),
          coins: eb("coins", "+", coins),
          best_floor: eb.fn<number>("greatest", ["best_floor", eb.val(after.floor)]),
        }))
        .where("id", "=", userId)
        .execute();
    }
    const floorNo = climbed ? 1 : run.floor_question_no + 1;
    // A run goes on whatever happens to its libraries, with the same question if need be.
    const next = ended
      ? question.id
      : ((await questionFor(trx, userId, run.day, after.floor, floorNo)) ??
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
  if (!done) return sameAgain(await ownRun(db, userId, runId), no, fighter);

  return {
    no,
    correct: verdict.correct,
    given: verdict.given,
    solution: solutionOf(question),
    events: done.events,
    run: await viewOf(db, done.updated, fighter),
  };
}

const none = () => new AppError(404, "not_found", "没有这条作答");

// What the model has to say about a translation: written when first asked for, then kept.
export async function comment(userId: number, runId: number, no: number) {
  const row = await db
    .selectFrom("answers")
    .select(["question_id", "correct", "given"])
    .where("run_id", "=", runId)
    .where("no", "=", no)
    .where("user_id", "=", userId)
    .executeTakeFirst();
  if (!row) throw none();
  const given = Given.parse(row.given);
  const question = await questionById(db, row.question_id);
  if (given.type !== "translation" || question.type !== "translation") throw none();
  if (given.comment !== undefined) return { comment: given.comment, better: given.better ?? "" };
  const word = question.words[0]?.text ?? "";
  const written = await commentOn(question.content, word, given, row.correct);
  await db
    .updateTable("answers")
    .set({ given: JSON.stringify({ ...given, ...written }) })
    .where("run_id", "=", runId)
    .where("no", "=", no)
    .execute();
  return written;
}
