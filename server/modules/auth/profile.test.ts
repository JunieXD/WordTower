import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { costOf } from "../../../shared/battle.ts";
import { HEROES } from "../../../shared/cast.ts";
import { GOALS } from "../../../shared/goals.ts";
import { ok, refusal } from "../../../test/client.ts";
import { addLibrary, player, wordsOf } from "../../../test/fixtures.ts";
import { answered, enter, questionOf, send, solve, stage } from "../../../test/play.ts";
import { db } from "../../platform/db.ts";

afterEach(() => {
  vi.useRealTimers();
});

let library = 0;
let question = 0;
beforeAll(async () => {
  const { id, words } = await addLibrary("cet4", wordsOf("four", 80));
  library = id;
  question = await questionOf("context", words[0]?.id);
});

test("the days in a row someone has answered something, from six to six", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2030-04-10T05:00:00+08:00") });
  const { api, id } = await player([library]);
  const days = async () => {
    const me = await ok(api.me.$get());
    return { today: me?.today, streak: me?.streak };
  };
  expect(await days()).toEqual({ today: 0, streak: 0 });
  // The 9th by the clock of the site, the 8th, the 7th; and one before a gap.
  await answered(id, question, 3, new Date("2030-04-10T04:00:00+08:00"));
  await answered(id, question, 1, new Date("2030-04-08T06:00:00+08:00"));
  await answered(id, question, 1, new Date("2030-04-08T05:59:00+08:00"));
  await answered(id, question, 1, new Date("2030-04-05T12:00:00+08:00"));
  expect(await days()).toEqual({ today: 3, streak: 3 });
  // A new day doesn't end it, a day without an answer does.
  vi.setSystemTime(new Date("2030-04-10T06:00:00+08:00"));
  expect(await days()).toEqual({ today: 0, streak: 3 });
  vi.setSystemTime(new Date("2030-04-11T06:00:00+08:00"));
  expect(await days()).toEqual({ today: 0, streak: 0 });
});

test("upgrades cost more each time, and more health is there at once", async () => {
  const { api, id } = await player([library]);
  const buy = (stat: "hp" | "attack" | "crit") => api.me.upgrade.$post({ json: { stat } });
  const own = (set: object) => db.updateTable("users").set(set).where("id", "=", id).execute();
  expect(await refusal(buy("attack"))).toBe("409 cannot_afford");
  await own({ coins: costOf(0) + costOf(1) });
  const run = await enter(api);
  expect(await ok(buy("hp"))).toMatchObject({ levels: { hp: 1 }, coins: costOf(1) });
  expect(await enter(api)).toMatchObject({ id: run.id, hp: 110, maxHp: 110 });
  expect(await ok(buy("hp"))).toMatchObject({ levels: { hp: 2 }, coins: 0 });
  await own({ coins: 9999, crit_level: 20 });
  expect(await refusal(buy("crit"))).toBe("409 at_most");
  await own({ coins: costOf(0) + costOf(1) + costOf(2) });
  const all = await Promise.allSettled(Array.from({ length: 8 }, () => ok(buy("attack"))));
  expect(all.filter((one) => one.status === "fulfilled")).toHaveLength(3);
  expect(await ok(api.me.$get())).toMatchObject({ levels: { attack: 3 }, coins: 0 });
});

test("health bought at the moment a climb starts counts for it", async () => {
  const { api, id } = await player([library]);
  const [buying, paid] = [Promise.withResolvers<void>(), Promise.withResolvers<void>()];
  const purchase = db.transaction().execute(async (trx) => {
    await trx.updateTable("users").set({ hp_level: 1 }).where("id", "=", id).execute();
    buying.resolve();
    await paid.promise;
  });
  await buying.promise;
  const run = enter(api);
  await new Promise((resolve) => {
    setTimeout(resolve, 100);
  });
  paid.resolve();
  await purchase;
  expect(await run).toMatchObject({ hp: 110, maxHp: 110 });
});

test("buying strength in the middle of an answer never gets either stuck", async () => {
  const { api, id } = await player([library]);
  await db.updateTable("users").set({ coins: 1_000_000 }).where("id", "=", id).execute();
  const buy = () => ok(api.me.upgrade.$post({ json: { stat: "hp" } }));
  let run = await enter(api);
  for (let i = 0; i < 15; i++) {
    const [result] = await Promise.all([
      ok(send(api, run.id, run.questionNo, solve(run.question, true))),
      buy(),
      buy(),
      buy(),
    ]);
    ({ run } = result);
  }
  expect(await enter(api)).toMatchObject({ questionNo: 16, hp: 550, maxHp: 550 });
});

test("a hero is bought once, and plays from the next climb on", async () => {
  const { api, id } = await player([library]);
  const choose = (hero: "knight" | "mage") => api.me.hero.$put({ json: { hero } });
  expect(await ok(api.me.$get())).toMatchObject({ hero: "knight", heroes: ["knight"] });
  expect(await refusal(choose("mage"))).toBe("409 cannot_afford");
  const { price } = HEROES.mage;
  await db
    .updateTable("users")
    .set({ coins: price + 7 })
    .where("id", "=", id)
    .execute();
  const { id: open } = await enter(api);
  await Promise.all([1, 2, 3].map(() => ok(choose("mage"))));
  expect(await ok(api.me.$get())).toMatchObject({
    hero: "mage",
    heroes: ["knight", "mage"],
    coins: 7,
  });
  expect(await enter(api)).toMatchObject({ id: open, fight: { hero: "knight" } });
  await db.updateTable("runs").set({ ended_at: new Date() }).where("id", "=", open).execute();
  expect(await enter(api)).toMatchObject({ fight: { hero: "mage" } });
  expect(await ok(choose("knight"))).toMatchObject({ hero: "knight", coins: 7 });
});

test("the goals of a day count up, pay once, and start over the next day", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2030-04-12T12:00:00+08:00") });
  const { api } = await player([library]);
  let run = await enter(api);
  await stage(run.id, {}, { enemy_hp: 9999 });
  const paid: string[] = [];
  for (let i = 0; i < GOALS.correct.most + 2; i++) {
    const reply = await ok(send(api, run.id, run.questionNo, solve(run.question, true)));
    ({ run } = reply);
    for (const event of reply.events) if (event.type === "goal") paid.push(event.goal);
  }
  expect(paid).toEqual(["combo", "correct"]);
  expect((await ok(api.me.$get()))?.goals).toEqual({ correct: 22, reviewed: 0, combo: 22 });
  vi.setSystemTime(new Date("2030-04-13T12:00:00+08:00"));
  ({ run } = await ok(send(api, run.id, run.questionNo, solve(run.question, true))));
  expect((await ok(api.me.$get()))?.goals).toMatchObject({ correct: 1 });
});
