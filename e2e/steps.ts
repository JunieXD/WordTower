import { expect, type Page, test as base } from "@playwright/test";

// Nothing may go wrong behind the scenes either.
export const test = base.extend<{ page: Page }>({
  page: async ({ page }, use) => {
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    page.on("console", (message) => {
      // The browser's own notes of a request that was refused, which some tests are about, and of a
      // font that was still on its way when the page was left.
      if (
        message.type() === "error" &&
        !/^Failed to load resource|downloadable font: download failed/.test(message.text())
      )
        problems.push(message.text());
    });
    await use(page);
    expect(problems).toEqual([]);
  },
});

let people = 0;
export const newName = () => `e2e${Date.now() % 1e6}_${process.pid}_${++people}`.slice(0, 20);

export async function register(page: Page, name = newName()) {
  await page.goto("/login");
  await page.getByRole("button", { name: "注册" }).first().click();
  await page.getByLabel("用户名").fill(name);
  await page.getByLabel(/^密码/).fill("secret1");
  await page.locator("form").getByRole("button", { name: "注册" }).click();
  await expect(page.getByRole("heading", { name: "选择要学习的词库" })).toBeVisible();
  return name;
}

// On the way into the tower for the first time: one press on a library, and in.
export const pick = (page: Page, library: string) =>
  page.getByRole("button", { name: new RegExp(`^${library} \\d+ 个单词$`) }).click();

// The one question of four words there is (server.ts), as they go into its blanks.
const CLOZE = ["clozeaaaa", "clozeabab", "clozeacac", "clozeadad"];

export const goOn = (page: Page) => page.getByRole("button", { name: /^(继续|查看结算)$/ });

// Answers whatever is asked. Of the made-up words the right answer is "word是".
export async function answer(page: Page, right: boolean) {
  const options = page.getByRole("button", { name: right ? /是$/ : /甲$/ });
  const field = page.getByRole("textbox", { name: "你的英文译文" });
  const letters = page.getByRole("textbox", { name: /^拼写单词/ });
  const four = page.getByRole("button", { name: CLOZE[0], exact: true });
  await expect(options.or(field).or(letters).or(four)).toBeVisible();
  if (await field.isVisible()) {
    // The model isn't there to mark a real one.
    await field.fill("没有");
    await field.press("Enter");
  } else if (await letters.isVisible()) {
    // "这里有一个fourabab。"
    const [word = ""] = /[a-z]+/.exec(await page.getByText(/^这里有一个/).innerText()) ?? [];
    await letters.fill(right ? word : word.charAt(0).repeat(word.length));
    await letters.press("Enter");
  } else if (await options.isVisible()) {
    await options.click();
  } else {
    for (const word of right ? CLOZE : CLOZE.toReversed())
      await page.getByRole("button", { name: word, exact: true }).click();
    await page.getByRole("button", { name: "提交" }).click();
  }
  await expect(goOn(page)).toBeVisible();
}
