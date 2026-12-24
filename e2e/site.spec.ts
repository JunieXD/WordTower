import { expect, type Page, test as base } from "@playwright/test";
import { z } from "zod";

// Nothing may go wrong behind the scenes either.
const test = base.extend<{ page: Page }>({
  page: async ({ page }, use) => {
    const problems: string[] = [];
    page.on("pageerror", (error) => problems.push(error.message));
    page.on("console", (message) => {
      // The browser's own note of a request that was refused, which some tests are about.
      if (message.type() === "error" && !message.text().startsWith("Failed to load resource"))
        problems.push(message.text());
    });
    await use(page);
    expect(problems).toEqual([]);
  },
});

let people = 0;
const newName = () => `e2e${Date.now() % 1e6}_${process.pid}_${++people}`.slice(0, 20);

async function register(page: Page, name = newName()) {
  await page.goto("/login");
  await page.getByRole("button", { name: "注册" }).first().click();
  await page.getByLabel("用户名").fill(name);
  await page.getByLabel(/^密码/).fill("secret1");
  await page.locator("form").getByRole("button", { name: "注册" }).click();
  await expect(page.getByRole("heading", { name: "先选一个要背的词库" })).toBeVisible();
  return name;
}

// On the way into the tower for the first time: one press on a library, and in.
const pick = (page: Page, library: string) =>
  page.getByRole("button", { name: new RegExp(`^${library} \\d+ 个词$`) }).click();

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

// The one question of four words there is (server.ts), as they go into its blanks.
const CLOZE = ["clozeaaaa", "clozeabab", "clozeacac", "clozeadad"];

const goOn = (page: Page) => page.getByRole("button", { name: /^(继续|看结算)$/ });

// Answers whatever is asked. Of the made-up words the right answer is "word是".
async function answer(page: Page, right: boolean) {
  const options = page.getByRole("button", { name: right ? /是$/ : /甲$/ });
  const field = page.getByRole("textbox", { name: "你的英文译文" });
  const four = page.getByRole("button", { name: CLOZE[0], exact: true });
  await expect(options.or(field).or(four)).toBeVisible();
  if (await field.isVisible()) {
    // The model isn't there to mark a real one.
    await field.fill("没有");
    await field.press("Enter");
  } else if (await options.isVisible()) {
    await options.click();
  } else {
    for (const word of right ? CLOZE : CLOZE.toReversed())
      await page.getByRole("button", { name: word, exact: true }).click();
    await page.getByRole("button", { name: "提交" }).click();
  }
  await expect(goOn(page)).toBeVisible();
}

test("someone new plays a run without an account, to the end, and then another", async ({
  page,
}) => {
  await page.goto("/");
  await page.getByRole("button", { name: "先玩一局" }).click();
  await pick(page, "cet4");
  await expect(page).toHaveURL("/combat");
  await expect(page.getByText("第 1 层")).toBeVisible();

  await answer(page, true);
  await expect(page.getByText(/答对了|没答对/)).toBeVisible();
  await goOn(page).click();
  // Back to the menu and in again: it goes on where it was.
  await page.getByRole("link", { name: /回到主页/ }).click();
  await page.getByRole("link", { name: /^继续闯塔/ }).click();

  for (let i = 0; i < 40; i++) {
    await answer(page, false);
    const last = (await goOn(page).textContent())?.includes("看结算");
    await goOn(page).click();
    if (last) break;
  }
  await expect(page.getByText("这一局到这里")).toBeVisible();
  await expect(page.getByRole("heading", { name: "答错的词" })).toBeVisible();
  await page.getByRole("button", { name: "再来一局" }).click();
  await expect(page.getByText("这一局到这里")).toBeHidden();
  await expect(page.getByText("100/100")).toBeVisible();
  await answer(page, true);

  await page.goto("/history");
  await page.getByRole("link", { name: /第 1 次闯塔/ }).click();
  await page.getByRole("button", { name: /只看答错的/ }).click();
  await expect(page.getByRole("button", { name: "看全部的题" })).toBeVisible();

  // And keeps it all with an account.
  const name = newName();
  await page.goto("/profile");
  await page.getByLabel("用户名").fill(name);
  await page.getByLabel(/^密码/).fill("secret1");
  await page.locator("form").getByRole("button", { name: "注册" }).click();
  await expect(page.getByText("注册好了")).toBeVisible();
  await page.getByRole("button", { name: "改密码" }).click();
  await page.getByLabel("现在的密码").fill("secret1");
  await page.getByLabel(/^新密码/).fill("secret2");
  await page.getByRole("dialog").getByRole("button", { name: "改密码" }).click();
  await expect(page.getByText("密码改好了")).toBeVisible();
  await page.getByRole("button", { name: "退出登录" }).click();
  await page.getByRole("button", { name: "退出", exact: true }).click();
  await page.getByRole("link", { name: "登录或注册" }).click();
  await page.getByLabel("用户名").fill(name);
  await page.getByLabel(/^密码/).fill("wrong-one");
  await page.locator("form").getByRole("button", { name: "登录" }).click();
  await expect(page.getByRole("alert")).toHaveText("用户名或密码不对");
  await page.getByLabel(/^密码/).fill("secret2");
  await page.locator("form").getByRole("button", { name: "登录" }).click();
  await expect(page.getByRole("link", { name: /^继续闯塔/ })).toBeVisible();
});

test("someone playing without an account can go to the one they have", async ({ page }) => {
  const name = await register(page);
  await page.goto("/profile");
  await page.getByRole("button", { name: "退出登录" }).click();
  await page.getByRole("button", { name: "退出", exact: true }).click();
  await page.getByRole("button", { name: "先玩一局" }).click();
  await expect(page.getByRole("heading", { name: "先选一个要背的词库" })).toBeVisible();
  await page.goto("/profile");
  await page.getByRole("link", { name: "登录" }).click();
  await expect(page.getByText("登录后，刚才试玩的进度不会带过去。")).toBeVisible();
  await page.getByRole("button", { name: "找人帮忙" }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("忘了密码");
  await page.getByRole("button", { name: "发送" }).click();
  await expect(page.getByText("收到，谢谢你")).toBeVisible();
  await page.getByLabel("用户名").fill(name);
  await page.getByLabel(/^密码/).fill("secret1");
  await page.locator("form").getByRole("button", { name: "登录" }).click();
  await expect(page).toHaveURL("/home");
  await page.goto("/profile");
  await expect(page.getByText(name)).toBeVisible();
});

test("the daily challenge, and the ranking", async ({ page }) => {
  const name = await register(page);
  await page.goto("/ranking");
  await page.getByRole("link", { name: "开始挑战" }).click();
  await expect(page.getByText("每日挑战")).toBeVisible();
  for (let i = 0; i < 12; i++) {
    await answer(page, false);
    const last = (await goOn(page).textContent())?.includes("看结算");
    await goOn(page).click();
    if (last) break;
  }
  await page.getByRole("button", { name: "看排行榜" }).click();
  await expect(page.getByRole("listitem").filter({ hasText: name })).toContainText("第 1 层");
  await page.getByRole("link", { name: "昨天" }).click();
  await expect(page.getByText("昨天没有人挑战。")).toBeVisible();
  // Once a day.
  await page.goto("/combat/daily");
  await expect(page).toHaveURL("/ranking");
});

test("a library of one's own", async ({ page }) => {
  await register(page);
  await page.getByRole("button", { name: "新建词库" }).click();
  await page.getByLabel("名字").fill("这周的生词");
  await page.getByRole("button", { name: "建好去加词" }).click();
  await page.getByRole("searchbox", { name: "找单词" }).fill("fourab");
  await page.getByRole("button", { name: "加上 fourabab" }).click();
  await page.getByRole("button", { name: "粘贴一整批" }).click();
  await page
    .getByRole("textbox", { name: "要加的单词" })
    .fill(
      "clozeaaaa clozeabab clozeacac clozeadad clozeaeae clozeafaf clozeagag clozeahah clozeaiai clozeajaj zzzz",
    );
  await page.getByRole("button", { name: "识别 11 个词" }).click();
  await expect(page.getByText("词典里没有这 1 个：zzzz")).toBeVisible();

  // Leaving now would lose it.
  await page.getByRole("link", { name: "主页" }).click();
  await page.getByRole("button", { name: "取消" }).click();
  await page.getByRole("button", { name: "去掉 clozeajaj" }).click();
  await page.getByRole("button", { name: "保存，共 10 个词" }).click();
  await expect(page).toHaveURL("/library");
  await page.getByRole("button", { name: "背这个：这周的生词" }).click();
  await page.getByRole("link", { name: "去闯塔" }).click();
  await expect(page.getByText("第 1 层")).toBeVisible();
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
  const say = page.getByRole("button", { name: /^读一遍 four/ });
  await say.click();
  await expect(page).toHaveTitle(/^“four/);
  // Which has nothing to do with the answer, nor with going on after it.
  await answer(page, true);
  await say.press("Enter");
  await expect(goOn(page)).toBeVisible();
});

test("a word is looked up in the story, the one asked about only afterwards", async ({ page }) => {
  await register(page);
  await pick(page, "cet4");
  await expect(page.getByText("不认识的词，点一下就能查。")).toBeVisible();
  const word = page.locator("mark").first();
  const box = page.locator("output").filter({ hasNotText: /^$/ });
  await word.click();
  await expect(box).toHaveText("先猜猜它的意思，答完就能查。");
  await page.keyboard.press("Escape");
  await expect(box).toBeHidden();
  await page.locator("[data-word]").first().click();
  await expect(box).toHaveText("词典里没有，多半是名字。");
  await answer(page, false);
  await word.click();
  await expect(box).toContainText(/^four\w+.*n\. four\w+是$/);

  // And it is among the words they have met.
  await page.goto("/words");
  await expect(page.getByRole("main").getByRole("listitem")).toContainText(/^four.*一天内再来/);
  // With the story they met it in.
  await page.getByText("一天内再来").click({ force: true });
  await expect(page.getByRole("article")).toContainText(/没答对.*Here is a four\w+\..*你选了/);
  await page.getByRole("link", { name: /记牢了$/ }).click();
  await expect(page.getByText("隔三周还忘不掉的词会到这里来。")).toBeVisible();
});

test("an answer gets there although the network fails, and counts once", async ({ page }) => {
  await register(page);
  await pick(page, "cet4");
  await expect(page.getByText("100/100")).toBeVisible();
  // First a proxy without a server behind it, then a reply that is lost on the way. Meanwhile it
  // shows which one was pressed, and pressing it again does nothing.
  let tries = 0;
  await page.route("**/answers", async (route) => {
    tries++;
    if (tries === 1) await route.fulfill({ status: 502, body: "Bad Gateway" });
    else if (tries === 2) {
      await route.fetch();
      await route.abort();
    } else await route.continue();
  });
  const wrong = page.getByRole("button", { name: /甲$/ });
  await wrong.click();
  await expect(wrong).toHaveClass(/key-main/);
  await wrong.click({ force: true });
  await expect(goOn(page)).toBeVisible();
  expect(tries).toBe(3);
  await page.unroute("**/answers");

  // And with no network at all for a moment.
  await goOn(page).click();
  await page.context().setOffline(true);
  await wrong.click();
  await page.waitForTimeout(1000);
  await page.context().setOffline(false);
  await expect(goOn(page)).toBeVisible();
  await page.goto("/history");
  await expect(page.getByText(/答对 0\/2/)).toBeVisible();
});

test("no form of a word that is asked about gives it away", async ({ page }) => {
  await register(page);
  await page.route("**/api/runs", async (route) => {
    const response = await route.fetch();
    const run = z
      .object({})
      .loose()
      .parse(await response.json());
    const question = {
      id: 1,
      type: "cloze",
      text: "She [[1]] tea and [[2]] it. He made [[3]] toast and [[4]].",
      options: ["Make", "drink", "some", "left"],
    };
    await route.fulfill({ response, json: { ...run, question } });
  });
  await page.route("**/api/words/look?word=made", (route) =>
    route.fulfill({ json: [{ id: 1, text: "make", phonetic: "", meaning: "v. 做" }] }),
  );
  await pick(page, "cet4");
  await page.locator("[data-word]").getByText("made", { exact: true }).click();
  await expect(page.getByText("先猜猜它的意思，答完就能查。")).toBeVisible();
});

test("the ranking of today is asked for when they come to it", async ({ page }) => {
  await register(page);
  await page.goto("/ranking?day=yesterday");
  await expect(page.getByText("昨天没有人挑战。")).toBeVisible();
  const asked = page.waitForRequest(/\/api\/daily\?day=today$/);
  await page.getByRole("link", { name: "今天" }).click();
  await asked;
  await expect(page.getByRole("link", { name: "开始挑战" })).toBeVisible();
});

test("the title page is there before its scripts, and what is pressed isn't lost", async ({
  page,
}) => {
  const { promise: soon, resolve: go } = Promise.withResolvers<void>();
  await page.route("**/assets/*.js", async (route) => {
    await soon;
    await route.continue();
  });
  await page.goto("/", { waitUntil: "commit" });
  await page.getByRole("button", { name: "先玩一局" }).click();
  go();
  await expect(page.getByRole("heading", { name: "先选一个要背的词库" })).toBeVisible();
  // Whoever has been here goes straight on.
  await page.goto("/");
  await expect(page).toHaveURL("/home");
});

// Something does go wrong behind the scenes here.
base("a script lost on the way doesn't leave the page hanging", async ({ page }) => {
  let lost = 0;
  await page.route(/\/assets\/entry\.client[^/]*\.js$/, async (route) => {
    if (lost++ === 0) await route.abort();
    else await route.continue();
  });
  await page.goto("/login");
  await expect(page.getByLabel("用户名")).toBeVisible();
  expect(lost).toBe(2);
});

test("pages that need an account send others to sign in, and back", async ({ page }) => {
  await page.goto("/history");
  await expect(page).toHaveURL("/login?next=%2Fhistory");
  await page.goto("/nothing/here");
  await expect(page.getByRole("heading", { name: "没有这个页面" })).toBeVisible();
  // Where the earlier version had something.
  await page.goto("/leaderboard");
  await expect(page).toHaveURL("/login?next=%2Franking");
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
  await expect(page.getByText("这一局在别处已经往前走了")).toBeVisible();
  await expect(page.getByText(`${run.hp}/100`)).toBeVisible();
  await answer(page, false);
  await expect(page.getByText(`${run.hp}/100`)).toBeHidden();
});

test("of quick choices the last one stays, however slow the first", async ({ page }) => {
  await register(page);
  await page.goto("/library");
  let held = false;
  await page.route("**/api/libraries/selected", async (route) => {
    if (!held) {
      held = true;
      await new Promise((resolve) => {
        setTimeout(resolve, 500);
      });
    }
    await route.continue();
  });
  const saved = page.waitForResponse(
    (response) =>
      response.url().endsWith("/selected") && response.request().postData()?.includes(",") === true,
  );
  await page.getByRole("button", { name: "背这个：cet4" }).click();
  await page.getByRole("button", { name: "背这个：cet6" }).click();
  await saved;
  await page.reload();
  await expect(page.getByRole("button", { name: /^在背：/ })).toHaveCount(2);
});

test("at the end of the trial an account goes on with the same run", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "先玩一局" }).click();
  await expect(page.getByRole("heading", { name: "先选一个要背的词库" })).toBeVisible();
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
  await expect(page.getByRole("heading", { name: /^试玩到这里/ })).toBeVisible();
  await page.unroute("**/api/runs");
  await page.getByLabel("用户名").fill(newName());
  await page.getByLabel(/^密码/).fill("secret1");
  await page.getByRole("button", { name: "接着爬" }).click();
  await answer(page, true);
});
