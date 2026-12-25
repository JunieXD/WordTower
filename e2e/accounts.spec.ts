import { expect } from "@playwright/test";
import { register, test } from "./steps.ts";

test("someone playing without an account can go to the one they have", async ({ page }) => {
  const name = await register(page);
  await page.goto("/profile");
  await page.getByRole("button", { name: "退出登录" }).click();
  await page.getByRole("button", { name: "退出", exact: true }).click();
  await page.getByRole("button", { name: "开始试玩" }).click();
  await expect(page.getByRole("heading", { name: "选择要学习的词库" })).toBeVisible();
  await page.goto("/profile");
  await page.getByRole("link", { name: "登录" }).click();
  await expect(page.getByText("登录后，试玩的进度不会合并到已有账号。")).toBeVisible();
  await page.getByRole("button", { name: "联系我们" }).click();
  await page.getByRole("dialog").getByRole("textbox").fill("忘了密码");
  await page.getByRole("button", { name: "发送" }).click();
  await expect(page.getByText("已提交，感谢反馈")).toBeVisible();
  await page.getByLabel("用户名").fill(name);
  await page.getByLabel(/^密码/).fill("secret1");
  await page.locator("form").getByRole("button", { name: "登录" }).click();
  await expect(page).toHaveURL("/home");
  await page.goto("/profile");
  await expect(page.getByText(name)).toBeVisible();
});

test("pages that need an account send others to sign in, and back", async ({ page }) => {
  await page.goto("/history");
  await expect(page).toHaveURL("/login?next=%2Fhistory");
  await page.goto("/nothing/here");
  await expect(page.getByRole("heading", { name: "页面不存在" })).toBeVisible();
  // Where the earlier version had something.
  await page.goto("/leaderboard");
  await expect(page).toHaveURL("/login?next=%2Franking");
});
