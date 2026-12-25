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
  await fillIn(page, name);
  await expect(page.getByRole("heading", { name: "选择要学习的词库" })).toBeVisible();
  return name;
}

// The form for a new account.
export async function fillIn(page: Page, name: string) {
  await page.getByLabel("用户名").fill(name);
  await page.getByLabel(/^密码/).fill("secret1");
  await page.locator("form").getByRole("button", { name: "注册" }).click();
}

// On the way into the tower for the first time: one press on a library, and in.
export const pick = (page: Page, library: string) =>
  page.getByRole("button", { name: new RegExp(`^${library} \\d+ 个单词$`) }).click();

// The one question of four words there is (server.ts), as they go into its blanks.
const CLOZE = ["clozeaaaa", "clozeabab", "clozeacac", "clozeadad"];

export const goOn = (page: Page) => page.getByRole("button", { name: /^(继续|查看结算)$/ });

export const press = (page: Page, name: string) =>
  page.getByRole("button", { name, exact: true }).click();

// Answers whatever is asked. Of the made-up words the right answer is "word是".
export async function answer(page: Page, right: boolean) {
  const options = page.getByRole("button", { name: right ? /是$/ : /甲$/ });
  const four = page.getByRole("button", { name: CLOZE[0], exact: true });
  const letters = page.getByText(/^点击字母拼写单词/);
  const chunks = page.getByText(/^点击下面的词块/);
  await expect(options.or(four).or(letters).or(chunks)).toBeVisible();
  // Whatever is typed into calls up the keyboard of a phone, which covers what there is to read.
  await expect(page.locator("input, textarea")).toHaveCount(0);
  if (await options.isVisible()) await options.click();
  else {
    let pieces = right ? CLOZE : CLOZE.toReversed();
    if (!(await four.isVisible())) {
      // "这里有一个fourabab。"
      const [word = ""] = /[a-z]+/.exec(await page.getByText(/^这里有一个/).innerText()) ?? [];
      if (await letters.isVisible())
        pieces = (right ? word : word.charAt(0).repeat(word.length)).split("");
      else pieces = right ? ["Here", "is a", `${word}.`] : ["Here"];
    }
    for (const piece of pieces) await press(page, piece);
    await press(page, "提交");
  }
  await expect(goOn(page)).toBeVisible();
}
