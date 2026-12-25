import { expect, type Page } from "@playwright/test";
import { z } from "zod";
import { answer, goOn, pick, press, register, test } from "./steps.ts";

const Run = z.looseObject({ id: z.number(), fight: z.looseObject({}) });

const word = async (page: Page) => (await page.locator("mark").first().textContent()) ?? "";
const row = (page: Page, text: string) =>
  page.getByRole("button", { name: new RegExp(`^回答(?:正确|错误)： ?${text}`) });

async function start(page: Page) {
  await register(page);
  await pick(page, "cet4");
  await expect(page.locator("mark").first()).toBeVisible();
}

test("whoever has gone on too soon looks at the questions before", async ({ page }) => {
  await start(page);
  await expect(page.getByRole("button", { name: "上一题" })).toHaveCount(0);
  const first = await word(page);
  await answer(page, false);
  await goOn(page).click();
  const second = await word(page);
  await answer(page, true);
  await goOn(page).click();

  const third = await word(page);
  await press(page, "上一题");
  const box = page.getByRole("dialog");
  await expect(box.locator("mark")).toHaveText(second);
  await expect(box).toContainText("回答正确");
  await expect(box.getByRole("button", { name: "下一题" })).toBeDisabled();
  await box.getByRole("button", { name: "上一题" }).click();
  await expect(box.locator("mark")).toHaveText(first);
  await expect(box).toContainText(/回答错误.*你的选择：/);
  await expect(box.getByRole("button", { name: "上一题" })).toBeDisabled();
  // What comes up in it is closed by itself.
  await box.getByRole("button", { name: "评价" }).click();
  await expect(page.getByRole("dialog", { name: "评价题目" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: "评价题目" })).toBeHidden();
  await box.locator("[data-word]").first().click();
  await expect(box.locator("output")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(box.locator("output")).toBeHidden();
  await box.getByRole("button", { name: "返回作答" }).click();
  await expect(box).toBeHidden();
  // Where they were.
  await expect(page.locator("mark").first()).toHaveText(third);
  await answer(page, true);
});

test("a run waits for whoever leaves it, and ends when they say so twice", async ({ page }) => {
  await start(page);
  await answer(page, true);
  await goOn(page).click();
  await press(page, "离开战斗");
  await page.getByRole("link", { name: "返回主页" }).click();
  await expect(page.getByRole("link", { name: /^继续闯塔/ })).toBeVisible();
  await press(page, "结束本局");
  await press(page, "取消");
  await page.getByRole("link", { name: /^继续闯塔/ }).click();

  // While the explanation is there, too.
  await answer(page, false);
  await press(page, "离开战斗");
  await press(page, "结束本局");
  const sure = page.getByRole("dialog", { name: "结束本局？" });
  await expect(sure).toContainText("无法再回到这一局");
  await sure.getByRole("button", { name: "结束本局" }).click();
  await expect(page.getByText("本局结束")).toBeVisible();
  await page.getByRole("button", { name: "返回主页" }).click();
  await expect(page.getByRole("link", { name: /^开始闯塔/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "结束本局" })).toHaveCount(0);
});

test("what went wrong is found again, line by line", async ({ page }) => {
  // So many questions that there is something to look for.
  test.slow();
  await start(page);
  const words: string[] = [];
  for (let i = 0; i < 9; i++) {
    words.push(await word(page));
    await answer(page, i !== 2 && i !== 5);
    await goOn(page).click();
    // Behind a guard there is a blessing to take first.
    const blessing = page.getByRole("heading", { name: "选择一项祝福" });
    await expect(blessing.or(page.locator("mark").first())).toBeVisible();
    if (await blessing.isVisible())
      await page.getByRole("listitem").first().getByRole("button").click();
  }
  const [, , wrong = "", right = "", , also = ""] = words;
  await press(page, "离开战斗");
  await press(page, "结束本局");
  await page.getByRole("dialog").getByRole("button", { name: "结束本局" }).click();

  // At the end of the run.
  await row(page, wrong).click();
  await expect(page.locator("mark")).toHaveText(wrong);
  await expect(row(page, right)).toHaveCount(0);

  // In the record of the run.
  await page.getByRole("link", { name: "查看全部题目" }).click();
  await expect(row(page, right)).toBeVisible();
  await page.getByRole("button", { name: /^2 ?答错$/ }).click();
  await expect(row(page, right)).toHaveCount(0);
  await expect(row(page, also)).toBeVisible();
  const search = page.getByRole("searchbox");
  await search.fill(wrong.toUpperCase());
  await expect(row(page, also)).toHaveCount(0);
  await row(page, wrong).click();
  await expect(page.locator("mark")).toHaveText(wrong);
  await search.fill("没有这样的题");
  await expect(page.getByText("没有符合条件的题目。")).toBeVisible();

  // And among all that ever went wrong.
  await page.goto("/history");
  await page.getByRole("link", { name: "错题" }).click();
  await expect(row(page, wrong)).toBeVisible();
  await expect(row(page, right)).toHaveCount(0);
  await search.fill(also);
  await expect(row(page, wrong)).toHaveCount(0);
  await expect(row(page, also)).toBeVisible();
  // Nothing old passes for what can't be had now.
  await page.route("**/mistakes?*", (route) =>
    route.fulfill({ status: 500, json: { error: { code: "internal", message: "出错了" } } }),
  );
  await search.fill(wrong);
  await expect(page.getByText("搜索失败，请重试。")).toBeVisible();
  await expect(row(page, also)).toHaveCount(0);
  await page.unroute("**/mistakes?*");
  await press(page, "重试");
  await expect(row(page, wrong)).toBeVisible();
});

test("a run that is ended stays so, whatever was on its way", async ({ page }) => {
  await start(page);
  await answer(page, true);
  await goOn(page).click();
  // The answer gets there, but what came of it takes its time.
  const late = Promise.withResolvers<void>();
  await page.route("**/answers", async (route) => {
    const response = await route.fetch();
    await late.promise;
    await route.fulfill({ response });
  });
  await page.getByRole("button", { name: /是$/ }).click();
  await press(page, "离开战斗");
  await press(page, "结束本局");
  await page.getByRole("dialog").getByRole("button", { name: "结束本局" }).click();
  await expect(page.getByText("本局结束")).toBeVisible();
  await expect(page.getByText("正确 2/2")).toBeVisible();
  const reply = page.waitForResponse("**/answers");
  late.resolve();
  await reply;
  await expect(page.getByText("本局结束")).toBeVisible();
  await expect(goOn(page)).toHaveCount(0);
});

test("a run that another device has ended comes to its end here, too", async ({ page }) => {
  await register(page);
  // With all the energy the skill takes.
  let id = 0;
  await page.route("**/api/runs", async (route) => {
    const response = await route.fetch();
    const run = Run.parse(await response.json());
    ({ id } = run);
    await route.fulfill({ response, json: { ...run, fight: { ...run.fight, energy: 9 } } });
  });
  await pick(page, "cet4");
  const skill = page.getByRole("button", { name: /^技能/ });
  await expect(skill).toBeVisible();
  const ended = await page.request.post(`/api/runs/${id}/end`, {
    headers: { origin: "http://localhost:3100" },
  });
  expect(ended.ok()).toBe(true);
  await skill.click();
  await expect(page.getByText("本局结束")).toBeVisible();
});
