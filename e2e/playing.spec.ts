import { expect } from "@playwright/test";
import { z } from "zod";
import { answer, goOn, newName, pick, register, test } from "./steps.ts";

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
  await page.goto("/");
  await page.getByRole("button", { name: "开始试玩" }).click();
  await pick(page, "cet4");
  await expect(page).toHaveURL("/combat");
  await expect(page.getByText("第 1 层")).toBeVisible();

  await answer(page, true);
  await expect(page.getByText(/回答正确|回答错误/)).toBeVisible();
  await goOn(page).click();
  // Back to the menu and in again: it goes on where it was.
  await page.getByRole("link", { name: /返回主页/ }).click();
  await page.getByRole("link", { name: /^继续闯塔/ }).click();

  for (let i = 0; i < 40; i++) {
    await answer(page, false);
    const last = (await goOn(page).textContent())?.includes("查看结算");
    await goOn(page).click();
    if (last) break;
  }
  await expect(page.getByText("本局结束")).toBeVisible();
  await expect(page.getByRole("heading", { name: "答错的单词" })).toBeVisible();
  await page.getByRole("button", { name: "再次挑战" }).click();
  await expect(page.getByText("本局结束")).toBeHidden();
  await expect(page.getByText("100/100")).toBeVisible();
  await answer(page, true);

  await page.goto("/history");
  await page.getByRole("link", { name: /第 1 次闯塔/ }).click();
  await page.getByRole("button", { name: /仅看答错的/ }).click();
  await expect(page.getByRole("button", { name: "查看全部题目" })).toBeVisible();

  // And keeps it all with an account.
  const name = newName();
  await page.goto("/profile");
  await page.getByLabel("用户名").fill(name);
  await page.getByLabel(/^密码/).fill("secret1");
  await page.locator("form").getByRole("button", { name: "注册" }).click();
  await expect(page.getByText("注册成功")).toBeVisible();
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

test("the blank that comes next is in sight, and the last one leads on to the button", async ({
  page,
}) => {
  await register(page);
  await page.route("**/api/runs", async (route) => {
    const response = await route.fetch();
    const run = z
      .object({})
      .loose()
      .parse(await response.json());
    const text = [1, 2, 3, 4].map((n) => `${"Then nothing came in. ".repeat(9)}[[${n}]]`).join(" ");
    const question = { id: 1, type: "cloze", text, options: ["one", "two", "three", "four"] };
    await route.fulfill({ response, json: { ...run, question } });
  });
  await pick(page, "cet4");
  for (const [i, word] of ["three", "one", "four", "two"].entries()) {
    const blank = page.getByRole("button", { name: `第 ${i + 1} 个空格` });
    if (i > 0) await expect(blank).toBeInViewport({ ratio: 1 });
    await page.getByRole("button", { name: word, exact: true }).click();
  }
  await expect(page.getByRole("button", { name: "提交" })).toBeFocused();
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

  await page.keyboard.press("1");
  const field = page.getByRole("textbox", { name: "你的英文译文" });
  if (await field.isVisible()) {
    await field.fill("没有");
    await field.press("Enter");
  }
  await expect(page.getByText("本局已在其他设备上继续")).toBeVisible();
  await expect(page.getByText(`${run.hp}/100`)).toBeVisible();
  await answer(page, false);
  await expect(page.getByText(`${run.hp}/100`)).toBeHidden();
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
  await page.getByLabel("用户名").fill(newName());
  await page.getByLabel(/^密码/).fill("secret1");
  await page.getByRole("button", { name: "注册并继续" }).click();
  await answer(page, true);
});
