import { beforeAll, expect, test } from "vitest";
import {
  changeCost,
  coinsFor,
  FIRST_COINS,
  potionCost,
  skillCost,
} from "../../../shared/battle.ts";
import { MONSTER_IDS } from "../../../shared/cast.ts";
import { Fight } from "../../../shared/schemas.ts";
import { ok, refusal } from "../../../test/client.ts";
import { addLibrary, player, wordsOf } from "../../../test/fixtures.ts";
import { type Api, enter, send, solve, stage } from "../../../test/play.ts";
import { db } from "../../platform/db.ts";

let library = 0;
beforeAll(async () => {
  ({ id: library } = await addLibrary("cet4", wordsOf("four", 80)));
});

const skill = (api: Api, id: number, no: number) =>
  api.runs[":id"].skill.$post({ param: { id: String(id) }, json: { no } });
type What = Parameters<Api["runs"][":id"]["rest"]["$post"]>[0]["json"]["what"];
const rest = (api: Api, id: number, what: What, no = 1) =>
  api.runs[":id"].rest.$post({ param: { id: String(id) }, json: { no, what } });
const pay = (id: number, coins: number) =>
  db.updateTable("users").set({ coins }).where("id", "=", id).execute();
const coinsOf = async (api: Api) => (await ok(api.me.$get()))?.coins;

test("a skill is used once however often it is asked for, and only with enough energy", async () => {
  const { api } = await player([library]);
  const run = await enter(api);
  const cost = skillCost(Fight.parse({ hero: "berserker" }));
  await stage(run.id, { hero: "berserker", energy: cost - 1 }, { hp: 50 });
  expect(await ok(skill(api, run.id, 1))).toMatchObject({ hp: 50, fight: { energy: cost - 1 } });
  await stage(run.id, { hero: "berserker", energy: cost }, { hp: 50 });
  await Promise.all([1, 2, 3].map(() => ok(skill(api, run.id, 1))));
  expect(await ok(skill(api, run.id, 1))).toMatchObject({ hp: 65, fight: { energy: 0 } });
});

test("the mage's hint leaves two choices, and is gone with the next question", async () => {
  const { api } = await player([library]);
  const run = await enter(api);
  await stage(run.id, { hero: "mage", energy: 9 }, { enemy_hp: 500 });
  const { hint, question } = await ok(skill(api, run.id, 1));
  if (hint?.type !== "context" || question?.type !== "context") throw new Error("No hint");
  expect(hint.out).toHaveLength(2);
  expect(hint.out).not.toContain(`${question.word}是`);
  const { run: after } = await ok(send(api, run.id, 1, solve(question, true)));
  expect(after).toMatchObject({ hint: null, fight: { skill: false, energy: 1 } });
});

test("at a rest a blessing is chosen, others and a potion are bought, each once", async () => {
  const { api, id } = await player([library]);
  const run = await enter(api);
  const offer = { choices: ["blade" as const, "body" as const], changes: 0, potion: false };
  const at = { floor: 6, hp: 40 };
  await stage(run.id, { hero: "ranger", offer }, at);

  expect(await refusal(rest(api, run.id, { type: "potion" }))).toBe("409 cannot_afford");
  await pay(id, 100);
  for (let i = 0; i < 2; i++)
    expect(await ok(rest(api, run.id, { type: "potion" }))).toMatchObject({ hp: 80 });
  expect(await coinsOf(api)).toBe(100 - potionCost(6));

  await pay(id, 100);
  for (let i = 0; i < 2; i++) {
    const { fight } = await ok(rest(api, run.id, { type: "change", changes: 0 }));
    expect(fight.offer).toMatchObject({ changes: 1, potion: true });
    expect(fight.offer?.choices).toHaveLength(3);
  }
  expect(await coinsOf(api)).toBe(100 - changeCost(6, 0));

  await stage(run.id, { hero: "ranger", offer }, at);
  expect(await refusal(rest(api, run.id, { type: "take", blessing: "wall" }))).toBe(
    "409 not_offered",
  );
  for (let i = 0; i < 2; i++) {
    expect(await ok(rest(api, run.id, { type: "take", blessing: "body" }))).toMatchObject({
      hp: 60,
      maxHp: 120,
      fight: { blessings: ["body"], offer: null },
    });
  }
});

test("in the daily challenge coins buy nothing", async () => {
  const { api, id } = await player();
  const run = await enter(api, true);
  await pay(id, 500);
  await stage(run.id, { offer: { choices: ["blade"], changes: 0, potion: false } }, { floor: 6 });
  expect(await refusal(rest(api, run.id, { type: "potion" }))).toBe("409 not_offered");
  expect(await refusal(rest(api, run.id, { type: "change", changes: 0 }))).toBe("409 not_offered");
  expect(await ok(rest(api, run.id, { type: "take", blessing: "blade" }))).toMatchObject({
    fight: { blessings: ["blade"] },
  });
});

test("nobody moves in someone else's run", async () => {
  const [mine, other] = [await player([library]), await player([library])];
  const run = await enter(mine.api);
  expect(await refusal(skill(other.api, run.id, 1))).toBe("404 not_found");
  expect(await refusal(rest(other.api, run.id, { type: "potion" }))).toBe("404 not_found");
});

test("the monsters someone has met and beaten are kept, the first of a kind brings more", async () => {
  const { api } = await player([library]);
  const run = await enter(api);
  const book = async () => (await ok(api.monsters.$get())).filter(({ beaten }) => beaten !== null);
  expect(await book()).toEqual([{ monster: run.fight.enemy, beaten: 0 }]);
  const earned = [];
  for (const no of [1, 2]) {
    await stage(run.id, { enemy: "worm" }, { enemy_hp: 1, floor: 8 });
    const { question } = await enter(api);
    const { events } = await ok(send(api, run.id, no, solve(question, true)));
    const falls = events.find((event) => event.type === "enemy_falls");
    earned.push(falls?.type === "enemy_falls" && [falls.coins, falls.first ?? false]);
  }
  expect(earned).toEqual([
    [coinsFor(8) + FIRST_COINS, true],
    [coinsFor(8), false],
  ]);
  expect(await book()).toContainEqual({ monster: "worm", beaten: 2 });
  expect(await ok(api.monsters.$get())).toHaveLength(MONSTER_IDS.length);
});

test("a stolen coin is gone from what someone has, and comes back with the rat's end", async () => {
  const { api, id } = await player([library]);
  const run = await enter(api);
  await pay(id, 3);
  await stage(run.id, { enemy: "rat" }, { coins: 50, floor: 2 });
  const { run: after, events } = await ok(send(api, run.id, 1, solve(run.question, false)));
  expect(events.at(-1)).toEqual({ type: "stolen", taken: 3 });
  expect(after).toMatchObject({ coins: 47, fight: { stolen: 3 } });
  expect(await coinsOf(api)).toBe(0);
});

test("there is a time for what someone has met, and none for what is new", async () => {
  const { api } = await player([library]);
  let run = await enter(api);
  expect(run).toMatchObject({ fresh: true, limit: null, revenge: false });
  const { question } = run;
  await ok(send(api, run.id, 1, solve(question, false)));
  await db
    .updateTable("runs")
    .set({ question_id: question?.id ?? 0, spelling: false })
    .where("id", "=", run.id)
    .execute();
  run = await enter(api);
  expect(run).toMatchObject({ fresh: false, revenge: true });
  expect(run.limit).toBeGreaterThan(3000);
  await stage(run.id, { enemy: "slime" }, { enemy_hp: 500 });
  const reply = await ok(send(api, run.id, 2, solve(question, true), 0));
  expect(reply.events[0]).toMatchObject({
    bonuses: [
      { why: "fast", percent: 60 },
      { why: "revenge", percent: 50 },
    ],
  });
});
