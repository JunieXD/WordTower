import { afterEach, beforeAll, expect, test, vi } from "vitest";
import { dayOf } from "../../../shared/day.ts";
import { DAILY_QUESTIONS, DAILY_TRANSLATIONS, TRIAL } from "../../../shared/limits.ts";
import { ok, refusal, visitor } from "../../../test/client.ts";
import { addLibrary, player, wordsOf } from "../../../test/fixtures.ts";
import { answered, enter, questionOf, send, solve } from "../../../test/play.ts";
import { db } from "../../platform/db.ts";
import { env } from "../../platform/env.ts";
import { mayTranslate } from "./service.ts";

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

test("guests can try so many questions, and go on where they were with an account", async () => {
  const api = visitor();
  const { id } = await ok(api.auth.guest.$post());
  await ok(api.libraries.selected.$put({ json: { ids: [library] } }));
  expect(await ok(api.me.$get())).toMatchObject({ left: TRIAL });
  await answered(id, question, TRIAL - 1);
  const run = await enter(api);
  const last = await ok(send(api, run.id, 1, solve(run.question, true)));
  expect(last.run).toMatchObject({ stop: "trial", question: null, ended: false });
  expect(await refusal(send(api, run.id, 2, solve(run.question, true)))).toBe("403 trial_over");
  expect(await enter(api)).toMatchObject({ id: run.id, stop: "trial", question: null });

  await ok(api.auth.claim.$post({ json: { username: "tried-it", password: "secret1" } }));
  const on = await enter(api);
  expect(on).toMatchObject({ id: run.id, questionNo: 2, stop: null });
  await ok(send(api, run.id, 2, solve(on.question, true)));
});

test("what costs more than playing needs an account", async () => {
  const api = visitor();
  await ok(api.auth.guest.$post());
  const refused = "403 account_needed";
  expect(await refusal(api.runs.$post({ json: { daily: true } }))).toBe(refused);
  expect(await refusal(api.libraries.$post({ json: { name: "我的" } }))).toBe(refused);
  expect(await refusal(api.words.$get({ query: { q: "a" } }))).toBe(refused);
  expect(await refusal(api.words.recognize.$post({ json: { words: ["a"] } }))).toBe(refused);
});

test("with an account there is a limit for a day, and the next day more", async () => {
  vi.useFakeTimers({ toFake: ["Date"], now: new Date("2030-03-03T05:00:00+08:00") });
  const { api, id } = await player([library]);
  const run = await enter(api);
  await answered(id, question, DAILY_QUESTIONS);
  expect(await refusal(send(api, run.id, 1, solve(run.question, true)))).toBe("403 day_full");
  expect(await enter(api)).toMatchObject({ stop: "day", question: null });
  vi.setSystemTime(new Date("2030-03-03T06:00:00+08:00"));
  const on = await enter(api);
  expect(on).toMatchObject({ id: run.id, stop: null });
  await ok(send(api, run.id, 1, solve(on.question, true)));
});

test("translations stop at one's own share, and at everyone's", async () => {
  const { id, username } = await player([library]);
  const other = await player([library]);
  const day = dayOf(new Date());
  expect(await mayTranslate({ id, username })).toBe(true);
  expect(await mayTranslate({ id, username: null })).toBe(false);
  await db.deleteFrom("model_usage").execute();
  await db
    .insertInto("model_usage")
    .values({ day, user_id: id, calls: DAILY_TRANSLATIONS, credits: 1 })
    .execute();
  expect(await mayTranslate({ id, username })).toBe(false);
  expect(await mayTranslate(other)).toBe(true);
  await db.updateTable("model_usage").set({ credits: env.MODEL_CREDITS_A_DAY }).execute();
  expect(await mayTranslate(other)).toBe(false);
  await db.deleteFrom("model_usage").execute();
});
