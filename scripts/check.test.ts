import { beforeEach, expect, test, vi } from "vitest";
import { checkCloze, checkContext, checkTranslation } from "./check.ts";

// What the model says to a check, given what it is shown.
let reply: (shown: string) => object = () => ({});
vi.mock("./model.ts", () => ({
  ask: ({ user }: { user: string }) => Promise.resolve(reply(user)),
}));
const letterOf = (meaning: string, shown: string) =>
  new RegExp(`^([A-D])\\. ${meaning}$`, "m").exec(shown)?.[1] ?? "?";
// Finds the option that means this.
const picks =
  (meaning: string, more: object = {}) =>
  (shown: string) => ({
    answer: letterOf(meaning, shown),
    also: [],
    sense: true,
    story: true,
    ...more,
  });
beforeEach(() => {
  reply = picks("发现");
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
  expect(await check(change)).toMatchObject({ ok: false, why });
});

const muchHard = () => Promise.resolve(["heavy", "wooden", "quiet", "library"]);
test("nor one with too many hard words", async () => {
  expect(await check({}, muchHard)).toMatchObject({
    ok: false,
    why: "难词太多：heavy wooden quiet library",
  });
});

test("nor one the model can't solve, or that it finds fault with", async () => {
  reply = picks("借用");
  expect(await check({})).toMatchObject({ ok: false, why: "看着故事选不出正确答案" });
  reply = picks("发现", { story: false });
  expect(await check({})).toMatchObject({ ok: false, why: "故事不通顺" });
  // Another option would do as well, which is unfair to whoever chooses that one.
  reply = (shown) => ({ ...picks("发现")(shown), also: [letterOf("锁上", shown)] });
  expect(await check({})).toMatchObject({ ok: false, why: "别的选项也说得通" });
});

test("a translation must use the word and fit its Chinese", async () => {
  const good = { zh: "他们在地下室发现了一封旧信。", en: "They discovered an old letter there." };
  reply = () => ({ same: true, zh: true, en: true });
  expect(await checkTranslation(good, discover)).toMatchObject({
    ok: true,
    content: { zh: good.zh, en: "They [[discovered]] an old letter there." },
  });
  expect(await checkTranslation({ ...good, en: "They found it there." }, discover)).toMatchObject({
    ok: false,
  });
  reply = () => ({ same: false, zh: true, en: true });
  expect(await checkTranslation(good, discover)).toMatchObject({
    ok: false,
    why: "译文和中文对不上",
  });
});

test("a cloze has each word once, and one place for each", async () => {
  const entries = ["travel", "ignore", "attract", "interest"].map((text) => ({
    text,
    meaning: "",
    forms: [],
    easy: true,
  }));
  const text =
    "The village lost its only doctor last spring. Since then, sick people have had to [[travel]] for two hours to reach the nearest hospital, and many of them simply [[ignore]] small problems until they become serious. The mayor hopes to [[attract]] a young doctor with a free house, but so far nobody has shown any [[interest]] in the offer, not even his own nephew.";
  reply = () => ({ answers: ["travel", "ignore", "attract", "interest"] });
  expect(await checkCloze({ text, zh: "村子没有医生了。" }, entries, nothingHard)).toMatchObject({
    ok: true,
  });
  const twice = text.replace("nobody", "nobody with interest");
  expect(await checkCloze({ text: twice, zh: "村子" }, entries, nothingHard)).toMatchObject({
    ok: false,
    why: "目标词在空以外又出现了",
  });
  reply = () => ({ answers: ["ignore", "travel", "attract", "interest"] });
  expect(await checkCloze({ text, zh: "村子没有医生了。" }, entries, nothingHard)).toMatchObject({
    ok: false,
    why: "第 1 个空答案不唯一",
  });
});
