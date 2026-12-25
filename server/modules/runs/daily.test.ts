import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { heroOf } from "../../../shared/battle.ts";
import { ok, refusal, visitor } from "../../../test/client.ts";
import { addLibrary, player, wordsOf } from "../../../test/fixtures.ts";
import { type Api, enter, send, solve } from "../../../test/play.ts";
import { db } from "../../platform/db.ts";

afterEach(() => {
  vi.useRealTimers();
});

let library = 0;
let words: { id: number; text: string }[] = [];
beforeAll(async () => {
  ({ id: library, words } = await addLibrary("cet4", wordsOf("four", 80)));
});

// The whole challenge: right and wrong as given, then wrong to the end.
async function climb({ api }: { api: Api }, answers: boolean[]) {
  let run = await enter(api, true);
  const asked = [];
  while (!run.ended) {
    asked.push(run.question?.id);
    const answer = solve(run.question, answers[asked.length - 1] ?? false);
    ({ run } = await ok(send(api, run.id, run.questionNo, answer)));
  }
  return { asked, run };
}

test("the daily challenge asks everyone the same, once a day, and ranks them", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2030-05-05T12:00:00+08:00") });
  const [ann, bob, eve] = [await player([library]), await player(), await player()];
  // Bought strength counts for nothing here.
  await db
    .updateTable("users")
    .set({ hp_level: 50, attack_level: 90, crit_level: 20 })
    .where("id", "=", ann.id)
    .execute();
  const right = Array.from({ length: 6 }, () => true);
  const first = await climb(ann, right);
  expect(first.run).toMatchObject({ day: "2030-05-05", maxHp: 100, attack: 10 });
  expect(first.run.fight.hero).toBe(heroOf("2030-05-05"));
  expect(first.run.floor).toBeGreaterThan(1);
  const second = await climb(bob, right);
  expect(second.asked).toEqual(first.asked);
  expect(second.run.enemyMaxHp).toBe(first.run.enemyMaxHp);
  expect(new Set(first.asked).size).toBe(first.asked.length);
  expect(await refusal(ann.api.runs.$post({ json: { daily: true } }))).toBe("409 day_done");
  // One more blow at the enemy there, or the last it needed.
  const best = await climb(eve, [...right, true]);

  const { day, ranking, mine } = await ok(bob.api.daily.$get({ query: {} }));
  expect(day).toBe("2030-05-05");
  expect(ranking.map(({ rank, name, floor }) => ({ rank, name, floor }))).toEqual([
    { rank: 1, name: eve.username, floor: best.run.floor },
    { rank: 2, name: ann.username, floor: first.run.floor },
    { rank: 3, name: bob.username, floor: first.run.floor },
  ]);
  expect(mine).toMatchObject({ rank: 3, ended: true, mine: true });

  vi.setSystemTime(new Date("2030-05-06T06:00:00+08:00"));
  // Yesterday's is still there to see.
  expect(await ok(bob.api.daily.$get({ query: { day: "yesterday" } }))).toEqual({
    day,
    ranking,
    mine,
  });
  expect(await ok(visitor().daily.$get({ query: {} }))).toEqual({
    day: "2030-05-06",
    ranking: [],
    mine: null,
  });
  expect(await enter(ann.api, true)).toMatchObject({ day: "2030-05-06", floor: 1 });
});

test("a story of the day is about a word's most common meaning", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2030-08-01T12:00:00+08:00") });
  // Of all words only one is still asked about so, and none is to be spelled.
  const [only] = words;
  const places = db.updateTable("question_words");
  await places.set({ place: 2 }).execute();
  await places
    .set({ place: 1 })
    .where("word_id", "=", only?.id ?? 0)
    .where("type", "=", "context")
    .execute();
  const { api } = await player();
  const { question } = await enter(api, true);
  await places.set({ place: 1 }).execute();
  expect(question).toMatchObject({ type: "context", word: only?.text });
});

test("a challenge still open at six is over", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2030-06-01T12:00:00+08:00") });
  const { api } = await player();
  const run = await enter(api, true);
  vi.setSystemTime(new Date("2030-06-02T06:00:00+08:00"));
  expect(await refusal(send(api, run.id, 1, solve(run.question, true)))).toBe("409 day_over");
});

test("many at once get the same first question of the day", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2030-07-01T12:00:00+08:00") });
  const people = await Promise.all(Array.from({ length: 8 }, () => player()));
  const runs = await Promise.all(people.map(({ api }) => enter(api, true)));
  expect(new Set(runs.map((run) => run.question?.id)).size).toBe(1);
});
