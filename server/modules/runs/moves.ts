import { sql } from "kysely";
import {
  bless,
  canUseSkill,
  changeCost,
  choicesFrom,
  drink,
  type Levels,
  potionCost,
  type RunState,
  useSkill,
} from "../../../shared/battle.ts";
import type { Blessing } from "../../../shared/cast.ts";
import type { RunView } from "../../../shared/run.ts";
import { db } from "../../platform/db.ts";
import { AppError } from "../../platform/errors.ts";
import type { Viewer } from "../../platform/http.ts";
import { columnsOf, fighterIn, luckIn, type Run, stateOf } from "./fight.ts";
import { ownRun, strengthOf, viewOf } from "./service.ts";

// What someone can do in a run besides answering. Each request says how it found things: one that is
// sent again finds them changed, and does nothing more.

type Next = { state: RunState; cost?: number } | null;

// Ends a run because they want to. What they have won in it stays theirs.
export async function end(viewer: Viewer, runId: number): Promise<RunView> {
  const run = await db.transaction().execute(async (trx) => {
    // In the same order as an answer does.
    await strengthOf(trx, viewer.id).forUpdate().executeTakeFirstOrThrow();
    const before = await ownRun(trx, viewer.id, runId, true);
    if (before.ended_at) return before;
    return trx
      .updateTable("runs")
      .set({ ended_at: sql<Date>`now()` })
      .where("id", "=", runId)
      .returningAll()
      .executeTakeFirstOrThrow();
  });
  return viewOf(run, viewer);
}

async function move(
  viewer: Viewer,
  runId: number,
  no: number,
  next: (run: Run, state: RunState, levels: Levels) => Next,
): Promise<RunView> {
  const run = await db.transaction().execute(async (trx) => {
    // In the same order as an answer does.
    const strength = await strengthOf(trx, viewer.id).forUpdate().executeTakeFirstOrThrow();
    const before = await ownRun(trx, viewer.id, runId, true);
    if (before.ended_at || before.question_no !== no) return before;
    const after = next(before, stateOf(before), strength);
    if (!after) return before;
    const { state, cost = 0 } = after;
    if (cost > strength.coins) throw new AppError(409, "cannot_afford", "金币不足");
    if (cost > 0) {
      await trx
        .updateTable("users")
        .set((eb) => ({ coins: eb("coins", "-", cost) }))
        .where("id", "=", viewer.id)
        .execute();
    }
    return trx
      .updateTable("runs")
      .set(columnsOf(state))
      .where("id", "=", runId)
      .returningAll()
      .executeTakeFirstOrThrow();
  });
  return viewOf(run, viewer);
}

export const skill = (viewer: Viewer, runId: number, no: number) =>
  move(viewer, runId, no, ({ day }, state, levels) =>
    canUseSkill(state) ? { state: useSkill(state, fighterIn(day, levels)) } : null,
  );

export type Rest =
  | { type: "take"; blessing: Blessing }
  // For coins, which only the tower has a use for.
  | { type: "change"; changes: number }
  | { type: "potion" };

export const rest = (viewer: Viewer, runId: number, no: number, what: Rest) =>
  move(viewer, runId, no, ({ day }, state, levels) => {
    const { offer, floor } = state;
    if (!offer) return null;
    const fighter = fighterIn(day, levels);
    if (what.type === "take") {
      if (!offer.choices.includes(what.blessing))
        throw new AppError(409, "not_offered", "该祝福不在可选范围内");
      return { state: bless(state, fighter, what.blessing) };
    }
    if (day !== null) throw new AppError(409, "not_offered", "每日挑战中不能使用金币");
    if (what.type === "change") {
      if (offer.changes !== what.changes) return null;
      const choices = choicesFrom(state, luckIn(day).floor(floor), true);
      return {
        state: { ...state, offer: { ...offer, choices, changes: offer.changes + 1 } },
        cost: changeCost(floor, offer.changes),
      };
    }
    if (offer.potion) return null;
    return {
      state: { ...state, hp: drink(state, fighter), offer: { ...offer, potion: true } },
      cost: potionCost(floor),
    };
  });
