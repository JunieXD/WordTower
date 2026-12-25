import { expect, type Page } from "@playwright/test";
import { z } from "zod";
import { answer, goOn, pick, register, test } from "./steps.ts";

const Loose = z.looseObject({});

// Has the server's answer about the run changed on its way.
const change = (page: Page, more: object, fight: object = {}) =>
  page.route(/\/api\/runs(\/\d+\/(skill|rest))?$/, async (route) => {
    const response = await route.fetch();
    const run = z.looseObject({ fight: Loose }).parse(await response.json());
    await route.fulfill({
      response,
      json: { ...run, ...more, fight: { ...run.fight, ...fight } },
    });
  });

test("a hero is looked at, unlocked and chosen, and strength is bought", async ({ page }) => {
  await register(page);
  await page.route("**/api/me", async (route) => {
    const response = await route.fetch();
    const me = Loose.parse(await response.json());
    await route.fulfill({ response, json: { ...me, coins: 500 } });
  });
  await page.goto("/upgrade");
  await expect(page.getByRole("button", { name: "使用中", exact: true })).toBeDisabled();
  await page.getByRole("button", { name: /^武士/ }).click();
  await expect(page.getByText("特长：连斩")).toBeVisible();
  await page.getByRole("button", { name: /^解锁/ }).click();
  await page.getByRole("dialog").getByRole("button", { name: "解锁" }).click();
  // Those coins are only on this page; the server knows better.
  await expect(page.getByText("金币不足")).toBeVisible();
});

test("the monsters met are in the book, and the rules can be read", async ({ page }) => {
  await register(page);
  await pick(page, "cet4");
  await answer(page, true);
  await page.goto("/home");
  await page.getByRole("link", { name: "怪物图鉴" }).click();
  await expect(page.getByText(/^已发现 [12]\/12 种/)).toBeVisible();
  await page.goto("/guide");
  await expect(page.getByRole("heading", { name: "伤害加成" })).toBeVisible();
});

test("the skill is used, and says before that what it does", async ({ page }) => {
  await register(page);
  await change(page, {}, { hero: "samurai", energy: 1 });
  await pick(page, "cet4");
  await page.getByRole("button", { name: /^技能居合，能量 1/ }).click();
  await expect(page.getByRole("dialog")).toContainText("造成 3 倍伤害");
  await page.getByRole("button", { name: "继续答题" }).click();
  await page.unroute(/\/api\/runs(\/\d+\/(skill|rest))?$/);

  await change(page, {}, { hero: "samurai", energy: 5 });
  await page.reload();
  const skill = page.getByRole("button", { name: "技能居合，可以使用" });
  await expect(skill).toBeVisible();
  await change(page, {}, { hero: "samurai", energy: 0, skill: true });
  await skill.click();
  await expect(page.getByRole("button", { name: "技能居合，生效中" })).toBeVisible();
  await answer(page, true);
});

test("behind a guard one of three blessings is chosen, and the climb goes on", async ({ page }) => {
  await register(page);
  const offer = { choices: ["blade", "spring", "calm"], changes: 0, potion: false };
  await change(page, { floor: 6, purse: 12 }, { offer });
  await pick(page, "cet4");
  await expect(page.getByRole("heading", { name: "选择一项祝福" })).toBeVisible();
  await expect(page.getByRole("button", { name: /^更换选项/ })).toBeDisabled();
  await expect(goOn(page)).toBeHidden();
  await change(page, {}, { offer: null, blessings: ["spring"] });
  await page.getByRole("button", { name: /甘泉/ }).click();
  await answer(page, true);
  await expect(page.getByText(/造成 \d+ 点伤害/)).toBeVisible();
});

test("a word is spelled letter by letter", async ({ page }) => {
  await register(page);
  const question = {
    id: 1,
    type: "spelling",
    zh: "他说他明天会来。",
    text: "He [[1]] he would come tomorrow.",
    first: "s",
    length: 4,
  };
  await change(page, { question, limit: 60_000, fresh: false });
  await pick(page, "cet4");
  const field = page.getByRole("textbox", { name: "拼写单词，共 4 个字母，首字母为 s" });
  await expect(page.getByText(/^速答 \+/)).toBeVisible();
  await field.click();
  await field.press("End");
  await page.keyboard.type("a1i");
  await expect(field).toHaveValue("sai");
  await expect(page.getByRole("button", { name: "提交" })).toBeDisabled();
  await page.keyboard.type("dx");
  await expect(field).toHaveValue("said");
  // The first letter stays.
  for (let i = 0; i < 6; i++) await page.keyboard.press("Backspace");
  await expect(field).toHaveValue("s");
  await page.keyboard.type("aid");
  await expect(page.getByRole("button", { name: "提交" })).toBeEnabled();
});
