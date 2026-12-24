import { expect } from "@playwright/test";
import { register, test } from "./steps.ts";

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
