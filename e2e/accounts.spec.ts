import { expect } from "@playwright/test";
import { register, test } from "./steps.ts";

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

test("pages that need an account send others to sign in, and back", async ({ page }) => {
  await page.goto("/history");
  await expect(page).toHaveURL("/login?next=%2Fhistory");
  await page.goto("/nothing/here");
  await expect(page.getByRole("heading", { name: "没有这个页面" })).toBeVisible();
  // Where the earlier version had something.
  await page.goto("/leaderboard");
  await expect(page).toHaveURL("/login?next=%2Franking");
});
