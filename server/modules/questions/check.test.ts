import { beforeEach, expect, test, vi } from "vitest";
import { checkCloze, checkContext, checkTranslation } from "./check.ts";

// The model's opinion of each draft, by the name of the question; whatever isn't said is a yes.
let opinion: Record<string, unknown> = {};
vi.mock("../../platform/llm.ts", async (load) => ({
  ...(await load<object>()),
  decide: (_: object, questions: Record<string, { criteria?: object }>) =>
    Promise.resolve(
      Object.fromEntries(Object.keys(questions).map((key) => [key, opinion[key] ?? 0.9])),
    ),
}));
beforeEach(() => {
  opinion = { solve: { a: 0.9, b: 0.05, c: 0.03, d: 0.02 } };
});

const nothingHard = (): Promise<string[]> => Promise.resolve([]);
const discover = { text: "discover", meaning: "v. 发现", forms: [], easy: true };
const draft = {
  word: "discover",
  story:
    "While cleaning the old library, Emma moved a heavy bookshelf. Behind it, she discovered a small wooden door. Nobody in the school had ever talked about it. She pushed it open and found a quiet garden full of flowers.",
  meaning: "发现",
  distractors: ["修理", "借用", "锁上"],
  why: "没人提过这扇门，她移开书架才看到。",
};
const check = (change: object, hard = nothingHard) =>
  checkContext({ ...draft, ...change }, discover, hard);

test("a good story is kept, with the word marked", async () => {
  const checked = await check({});
  expect(checked).toMatchObject({ ok: true, content: { meaning: "发现" } });
  expect(checked.ok && checked.content.story).toContain("she [[discovered]] a small");
});

test.each([
  ["without the word", { story: draft.story.replace("discovered", "saw") }, "故事里没有目标词"],
  ["too short", { story: "She discovered a door." }, "故事太短或太长"],
  ["with an option inside another", { distractors: ["发现了", "借用", "锁上"] }, "选项互相包含"],
  ["with English in an option", { distractors: ["fix", "借用", "锁上"] }, "选项写法不对"],
  ["with too few options", { distractors: ["修理", "借用"] }, "干扰项不是 3 个"],
])("a story %s is not", async (_, change, why) => {
  expect(await check(change)).toEqual({ ok: false, why });
});

const muchHard = () => Promise.resolve(["heavy", "wooden", "quiet", "library"]);
test("nor one with too many hard words", async () => {
  expect(await check({}, muchHard)).toEqual({
    ok: false,
    why: "难词太多：heavy wooden quiet library",
  });
});

test("nor one the model can't solve", async () => {
  opinion = { solve: { a: 0.4, b: 0.6 } };
  expect(await check({})).toEqual({ ok: false, why: "看着故事选不出正确答案" });
});

test("a translation must use the word and fit its Chinese", async () => {
  const good = { zh: "他们在地下室发现了一封旧信。", en: "They discovered an old letter there." };
  expect(await checkTranslation(good, discover)).toEqual({
    ok: true,
    content: { zh: good.zh, en: "They [[discovered]] an old letter there." },
  });
  expect(await checkTranslation({ ...good, en: "They found it there." }, discover)).toMatchObject({
    ok: false,
  });
  opinion = { same: 0.2 };
  expect(await checkTranslation(good, discover)).toEqual({ ok: false, why: "译文和中文对不上" });
});

// Certain which word goes where.
const sure = (words: string[]) =>
  Object.fromEntries(words.map((word, i) => [`b${i}`, { [word]: 0.9 }]));

test("a cloze has each word once, and one place for each", async () => {
  const entries = ["travel", "ignore", "attract", "interest"].map((text) => ({
    text,
    meaning: "",
    forms: [],
    easy: true,
  }));
  const text =
    "The village lost its only doctor last spring. Since then, sick people have had to [[travel]] for two hours to reach the nearest hospital, and many of them simply [[ignore]] small problems until they become serious. The mayor hopes to [[attract]] a young doctor with a free house, but so far nobody has shown any [[interest]] in the offer, not even his own nephew.";
  opinion = sure(["travel", "ignore", "attract", "interest"]);
  expect(await checkCloze({ text, zh: "村子没有医生了。" }, entries, nothingHard)).toMatchObject({
    ok: true,
  });
  const twice = text.replace("nobody", "nobody with interest");
  expect(await checkCloze({ text: twice, zh: "村子" }, entries, nothingHard)).toMatchObject({
    ok: false,
    why: "目标词在空以外又出现了",
  });
  opinion = { ...opinion, b1: { ignore: 0.4, travel: 0.5 } };
  expect(await checkCloze({ text, zh: "村子没有医生了。" }, entries, nothingHard)).toMatchObject({
    ok: false,
    why: "第 2 个空答案不唯一",
  });
});
