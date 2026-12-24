import { expect, test as base } from "@playwright/test";
import { goOn, pick, register, test } from "./steps.ts";

test("an answer gets there although the network fails, and counts once", async ({ page }) => {
  await register(page);
  await pick(page, "cet4");
  await expect(page.getByText("100/100")).toBeVisible();
  // First a proxy without a server behind it, then a reply that is lost on the way, then one of which
  // only half gets there. Meanwhile it shows which one was pressed, and pressing it again does
  // nothing.
  let tries = 0;
  await page.route("**/answers", async (route) => {
    tries++;
    if (tries === 1) await route.fulfill({ status: 502, body: "Bad Gateway" });
    else if (tries === 2) {
      await route.fetch();
      await route.abort();
    } else if (tries === 3) await route.fulfill({ status: 200, body: '{"no":1,"corr' });
    else await route.continue();
  });
  const wrong = page.getByRole("button", { name: /甲$/ });
  await wrong.click();
  await expect(wrong).toHaveClass(/key-main/);
  await wrong.click({ force: true });
  await expect(page.getByText("网络不太稳，正在重试")).toBeVisible();
  await expect(goOn(page)).toBeVisible({ timeout: 10_000 });
  expect(tries).toBe(4);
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

test("a page that can't get what it shows says so while it tries again", async ({ page }) => {
  await register(page);
  let lost = 0;
  await page.route("**/api/me", async (route) => {
    lost++;
    // The network of a hotel, which has something else to show first.
    if (lost === 1) await route.fulfill({ status: 200, body: "<html>请先登录</html>" });
    else if (lost === 2) await route.abort();
    else await route.continue();
  });
  await page.goto("/history");
  await expect(page.getByText("网络不太稳，正在重试")).toBeVisible();
  await expect(page.getByRole("heading", { name: "历史记录" })).toBeVisible();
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
