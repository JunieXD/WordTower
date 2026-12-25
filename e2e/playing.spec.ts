import { expect, type Page } from "@playwright/test";
import { z } from "zod";
import { answer, fillIn, goOn, newName, pick, press, register, test } from "./steps.ts";

// What the tests need of a run.
const Run = z.object({
  id: z.number(),
  hp: z.number(),
  questionNo: z.number(),
  question: z.object({ type: z.string() }),
});
const Reply = z
  .union([z.object({ run: Run }), Run])
  .transform((reply) => ("run" in reply ? reply : { run: reply }));

test("someone new plays a run without an account, to the end, and then another", async ({
  page,
}) => {
  // A whole run, one question after another.
  test.slow();
  await page.goto("/");
  await page.getByRole("button", { name: "开始试玩" }).click();
  await pick(page, "cet4");
  await expect(page).toHaveURL("/combat");
  await expect(page.getByText("第 1 层")).toBeVisible();

  await answer(page, true);
  await expect(page.getByText(/回答正确|回答错误/)).toBeVisible();
  await goOn(page).click();
  // Back to the menu and in again: it goes on where it was.
  await press(page, "离开战斗");
  await page.getByRole("link", { name: "返回主页" }).click();
  await page.getByRole("link", { name: /^继续闯塔/ }).click();

  for (let i = 0; i < 40; i++) {
    await answer(page, false);
    const last = (await goOn(page).textContent())?.includes("查看结算");
    await goOn(page).click();
    if (last) break;
  }
  await expect(page.getByText("本局结束")).toBeVisible();
  await expect(page.getByRole("heading", { name: /^答错的题目/ })).toBeVisible();
  await page.getByRole("button", { name: "再次挑战" }).click();
  await expect(page.getByText("本局结束")).toBeHidden();
  await expect(page.getByText("100/100")).toBeVisible();
  await answer(page, true);

  await page.goto("/history");
  await page.getByRole("link", { name: /第 1 次闯塔/ }).click();
  await page.getByRole("button", { name: /^\d+ ?答错$/ }).click();
  await expect(page.getByRole("button", { name: /^回答正确/ })).toHaveCount(0);

  // And keeps it all with an account.
  const name = newName();
  await page.goto("/profile");
  await page.getByRole("link", { name: "注册", exact: true }).click();
  await fillIn(page, name);
  await expect(page.getByText("注册成功")).toBeVisible();
  await expect(page).toHaveURL("/profile");
  await page.getByRole("button", { name: "修改密码" }).click();
  await page.getByLabel("当前密码").fill("secret1");
  await page.getByLabel(/^新密码/).fill("secret2");
  await page.getByRole("dialog").getByRole("button", { name: "保存" }).click();
  await expect(page.getByText("密码已修改")).toBeVisible();
  await page.getByRole("button", { name: "修改用户名" }).click();
  await page.getByRole("textbox", { name: "用户名" }).fill(`${name}x`);
  await page.getByRole("dialog").getByRole("button", { name: "保存" }).click();
  await expect(page.getByText(`${name}x`, { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "退出登录" }).click();
  await page.getByRole("button", { name: "退出", exact: true }).click();
  await page.getByRole("link", { name: "登录或注册" }).click();
  await page.getByLabel("用户名").fill(`${name}x`);
  await page.getByLabel(/^密码/).fill("wrong-one");
  await page.locator("form").getByRole("button", { name: "登录" }).click();
  await expect(page.getByRole("alert")).toHaveText("用户名或密码错误");
  await page.getByLabel(/^密码/).fill("secret2");
  await page.locator("form").getByRole("button", { name: "登录" }).click();
  await expect(page.getByRole("link", { name: /^继续闯塔/ })).toBeVisible();
});

test("the daily challenge, and the ranking", async ({ page }) => {
  // To its end, too.
  test.slow();
  const name = await register(page);
  await page.goto("/ranking");
  await page.getByRole("link", { name: "开始挑战" }).click();
  await expect(page.getByText("每日挑战")).toBeVisible();
  for (let i = 0; i < 12; i++) {
    await answer(page, false);
    const last = (await goOn(page).textContent())?.includes("查看结算");
    await goOn(page).click();
    if (last) break;
  }
  await page.getByRole("button", { name: "查看排行榜" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: name })).toContainText("第 1 层");
  await page.getByRole("link", { name: "昨天" }).click();
  await expect(page.getByText("昨天无人参加挑战。")).toBeVisible();
  // Once a day.
  await page.goto("/combat/daily");
  await expect(page).toHaveURL("/ranking");
});

test("with the keyboard alone", async ({ page }) => {
  await register(page);
  await pick(page, "cet6");
  await expect(page.getByText("第 1 层")).toBeVisible();
  const story = page.locator("p[lang=en] mark");
  if (await story.isVisible()) {
    await expect(page.getByRole("button", { name: /是$/ })).toBeEnabled();
    await page.keyboard.press("2");
    await expect(goOn(page)).toBeFocused();
    await expect(goOn(page)).toBeEnabled();
    await page.keyboard.press("Enter");
    await expect(goOn(page)).toBeHidden();
  }
});

test("reads the word out", async ({ page }) => {
  await page.addInitScript(() => {
    SpeechSynthesis.prototype.speak = ({ text }) => {
      document.title = `“${text}”`;
    };
  });
  await register(page);
  await pick(page, "cet4");
  const say = page.getByRole("button", { name: /^朗读 four/ });
  await say.click();
  await expect(page).toHaveTitle(/^“four/);
  // Which has nothing to do with the answer, nor with going on after it.
  await answer(page, true);
  await say.press("Enter");
  await expect(goOn(page)).toBeVisible();
});

// Has them asked this first.
const ask = (page: Page, question: object) =>
  page.route("**/api/runs", async (route) => {
    const response = await route.fetch();
    const run = z.looseObject({}).parse(await response.json());
    await route.fulfill({ response, json: { ...run, question: { id: 1, ...question } } });
  });

const long = [1, 2, 3, 4].map((n) => `${"Then nothing came in. ".repeat(9)}[[${n}]]`).join(" ");
const words = ["one", "two", "three", "four"];

test("the blank that comes next is in sight, and the last one leads on to the button", async ({
  page,
}) => {
  await register(page);
  await ask(page, { type: "cloze", text: long, options: words });
  await pick(page, "cet4");
  const blank = (n: number) => page.getByRole("button", { name: `第 ${n} 个空格` });
  for (const [i, word] of ["three", "one", "four", "two"].entries()) {
    if (i > 0) await expect(blank(i + 1)).toBeInViewport({ ratio: 1 });
    await press(page, word);
  }
  await expect(page.getByRole("button", { name: "提交" })).toBeFocused();
  // One that is pressed is empty again, and what is chosen next goes there.
  await blank(3).click();
  await press(page, "four");
  await expect(blank(3)).toHaveText("four");
  await press(page, "撤回");
  await expect(blank(4)).toHaveText("4");
});

test("moving a finger over what there is to press doesn't move the text", async ({
  page,
  browserName,
}) => {
  test.skip(browserName === "webkit", "It has no wheel as a phone");
  await register(page);
  await ask(page, { type: "cloze", text: long, options: words });
  await pick(page, "cet4");
  const top = async () => (await page.locator("[data-word]").first().boundingBox())?.y ?? 0;
  const before = await top();
  await page.getByRole("button", { name: "two", exact: true }).hover();
  await page.mouse.wheel(0, 300);
  await page.waitForTimeout(300);
  expect(await top()).toBe(before);
  await page.locator("[data-word]").first().hover();
  await page.mouse.wheel(0, 300);
  await expect.poll(top).toBeLessThan(before);
});

test("after an answer the text is still there, with what was wrong put right", async ({ page }) => {
  await register(page);
  await ask(page, { type: "cloze", text: long, options: words });
  // In place of what the server says to another question.
  const text = long.replace(/\[\[(\d)\]\]/g, (_, n: string) => `[[${words[Number(n) - 1] ?? ""}]]`);
  const reply = {
    given: { type: "cloze", words: ["two", "one", "three", "four"] },
    solution: {
      type: "cloze",
      text,
      zh: "什么也没有进来。",
      words: words.map((word) => ({ text: word, meaning: `n. ${word}` })),
    },
  };
  await page.route("**/answers", async (route) => {
    const { no } = z.object({ no: z.number() }).parse(route.request().postDataJSON());
    const response = await route.fetch({
      postData: { no, answer: { type: "context", choice: "?" } },
    });
    const result = z.looseObject({}).parse(await response.json());
    await route.fulfill({ response, json: { ...result, ...reply } });
  });
  await pick(page, "cet4");
  for (const word of reply.given.words) await press(page, word);
  await press(page, "提交");
  await expect(goOn(page)).toBeInViewport({ ratio: 1 });
  const first = page.getByRole("button", { name: "第 1 个空格" });
  await expect(first).toBeInViewport({ ratio: 1 });
  await expect(first).toHaveText("two one");
});

// About as long as they come in the bank.
const LONG = [
  {
    type: "context",
    word: "extraordinary",
    phonetic: "ɪkˈstrɔːdnri",
    story: `${"Nobody in the village had ever seen it. ".repeat(6)}It was [[extraordinary]].`,
    options: ["非凡的", "普通的", "严格要求的", "经验丰富的"],
  },
  { type: "cloze", text: long, options: ["composition", "extraordinary", "wall", "reply"] },
  {
    type: "translation",
    zh: "那个山村一直很贫穷，孩子们每天上学都要走很远的路。",
    chunks:
      "People in that mountain|have always lived|in|poverty,|and the children|walk|a long|way|to school.|smell,|custom,|bishop,".split(
        "|",
      ),
  },
  {
    type: "spelling",
    zh: "这项研究的国际化程度很高，来自很多国家的人都参加了。",
    text: "The study is highly [[1]], and people from many countries take part in it.",
    letters: "intearoldcs".split(""),
    length: 13,
  },
];

test("in a small window, high or wide, all of what comes last to press is in sight", async ({
  page,
}) => {
  await register(page);
  await pick(page, "cet4");
  await expect(page.getByText("第 1 层")).toBeVisible();
  for (const question of LONG) {
    await ask(page, question);
    await page.goto("/combat");
    const last =
      question.type === "context"
        ? page.getByRole("button", { name: "经验丰富的" })
        : page.getByRole("button", { name: "提交" });
    for (const [width, height] of [
      [375, 553],
      [360, 616],
      [390, 664],
      [844, 340],
      [1024, 560],
    ] as const) {
      await page.setViewportSize({ width, height });
      await expect(last).toBeInViewport({ ratio: 1 });
      const over = () => page.evaluate(() => document.documentElement.scrollHeight - innerHeight);
      expect(await over()).toBeLessThanOrEqual(0);
    }
    await page.unroute("**/api/runs");
  }
});

test("goes on from where another device got to", async ({ page }) => {
  await register(page);
  await pick(page, "cet4");
  await expect(page.getByText("100/100")).toBeVisible();

  // The other device, with two wrong answers.
  const send = async (path: string, data: object) =>
    Reply.parse(
      await (
        await page.request.post(path, { data, headers: { origin: "http://localhost:3100" } })
      ).json(),
    );
  let { run } = await send("/api/runs", { daily: false });
  for (let i = 0; i < 2; i++) {
    const { type } = run.question;
    const wrong = type === "context" ? { type, choice: "?" } : { type, text: "没有" };
    ({ run } = await send(`/api/runs/${run.id}/answers`, { no: run.questionNo, answer: wrong }));
  }

  await page.getByRole("button", { name: /甲$/ }).click();
  await expect(page.getByText("本局已在其他设备上继续")).toBeVisible();
  await expect(page.getByText(`${run.hp}/100`)).toBeVisible();
  await answer(page, false);
  await expect(page.getByText(`${run.hp}/100`)).toBeHidden();

  // Nor is a skill used on a question that is over.
  await page.route("**/api/runs", async (route) => {
    const response = await route.fetch();
    const entered = z.looseObject({ fight: z.looseObject({}) }).parse(await response.json());
    const fight = { ...entered.fight, hero: "samurai", energy: 5 };
    await route.fulfill({ response, json: { ...entered, fight } });
  });
  await page.reload();
  const skill = page.getByRole("button", { name: "技能居合，可以使用" });
  await expect(skill).toBeVisible();
  ({ run } = await send("/api/runs", { daily: false }));
  ({ run } = await send(`/api/runs/${run.id}/answers`, {
    no: run.questionNo,
    answer: { type: run.question.type, choice: "?", text: "没有" },
  }));
  await skill.click();
  await expect(page.getByText("本局已在其他设备上继续")).toBeVisible();
  await expect(page.getByText(`${run.hp}/100`)).toBeVisible();
});

test("at the end of the trial an account goes on with the same run", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "开始试玩" }).click();
  await expect(page.getByRole("heading", { name: "选择要学习的词库" })).toBeVisible();
  // As the server says it when someone has had their questions.
  await page.route("**/api/runs", async (route) => {
    const response = await route.fetch();
    const run = z
      .object({})
      .loose()
      .parse(await response.json());
    await route.fulfill({ response, json: { ...run, stop: "trial", question: null } });
  });
  await pick(page, "cet4");
  await expect(page.getByRole("heading", { name: /^试玩题数已用完/ })).toBeVisible();
  await page.unroute("**/api/runs");
  await page.getByRole("link", { name: "注册并继续" }).click();
  await fillIn(page, newName());
  await expect(page).toHaveURL("/combat");
  await answer(page, true);
});
