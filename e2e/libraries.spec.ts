import { expect } from "@playwright/test";
import { register, test } from "./steps.ts";

test("a library of one's own", async ({ page }) => {
  await register(page);
  await page.getByRole("button", { name: "新建词库" }).click();
  await page.getByLabel("名称").fill("这周的生词");
  await page.getByRole("button", { name: "创建并添加" }).click();
  await page.getByRole("searchbox", { name: "查找单词" }).fill("fourab");
  await page.getByRole("button", { name: "添加 fourabab" }).click();
  await page.getByRole("button", { name: "批量添加" }).click();
  await page
    .getByRole("textbox", { name: "要添加的单词" })
    .fill(
      "clozeaaaa clozeabab clozeacac clozeadad clozeaeae clozeafaf clozeagag clozeahah clozeaiai clozeajaj zzzz",
    );
  await page.getByRole("button", { name: "识别 11 个单词" }).click();
  await expect(page.getByText("以下 1 个词未收录：zzzz")).toBeVisible();

  // Leaving now would lose it.
  await page.getByRole("link", { name: /^(主页|返回)$/ }).click();
  await page.getByRole("button", { name: "取消" }).click();
  await page.getByRole("button", { name: "移除 clozeajaj" }).click();
  await page.getByRole("button", { name: "修改名称" }).click();
  await page.getByRole("textbox", { name: "名称" }).fill("上周的生词");
  await page.getByRole("button", { name: "确定" }).click();
  await page.getByRole("button", { name: "保存（共 10 个单词）" }).click();
  await expect(page).toHaveURL("/library");
  await page.getByRole("button", { name: "学习：上周的生词", exact: true }).click();
  await page.getByRole("link", { name: "开始闯塔" }).click();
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
  await page.getByRole("button", { name: "学习：cet4", exact: true }).click();
  await page.getByRole("button", { name: "学习：cet6", exact: true }).click();
  await saved;
  await page.reload();
  await expect(page.getByRole("button", { name: /^学习中：/ })).toHaveCount(2);
});
