import { expect, type Page } from "@playwright/test";
import { z } from "zod";
import { answer, goOn, pick, press, register, test } from "./steps.ts";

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

test("a skill that is still on its way keeps the answer waiting", async ({ page }) => {
  await register(page);
  await change(page, {}, { hero: "samurai", energy: 5 });
  await pick(page, "cet4");
  const option = page.getByRole("button", { name: /是$/ });
  await expect(option).toBeEnabled();
  const { promise: soon, resolve: go } = Promise.withResolvers<void>();
  await page.route("**/skill", async (route) => {
    await soon;
    await route.fallback();
  });
  await page.getByRole("button", { name: "技能居合，可以使用" }).click();
  await expect(option).toBeDisabled();
  go();
  await expect(option).toBeEnabled();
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

test("a word is spelled with its letters, each as often as it takes", async ({ page }) => {
  await register(page);
  const question = {
    id: 1,
    type: "spelling",
    zh: "一只小猫坐在门口。",
    text: "A [[1]] sat at the door.",
    letters: ["t", "i", "n", "k", "e"],
    length: 6,
  };
  await change(page, { question, limit: 60_000, fresh: false });
  await pick(page, "cet4");
  await expect(page.getByText(/^速答 \+/)).toBeVisible();
  const word = page.getByRole("status", { name: /^共 6 个字母/ });
  const send = page.getByRole("button", { name: "提交" });
  for (const letter of "kitt") await press(page, letter);
  await expect(word).toHaveText("kitt");
  await expect(send).toBeDisabled();
  await press(page, "撤回");
  await expect(word).toHaveText("kit");
  // Or with a keyboard, which has letters that aren't there.
  await page.keyboard.type("tsex");
  await expect(word).toHaveText("kitte");
  await page.keyboard.press("n");
  await expect(word).toHaveText("kitten");
  await expect(send).toBeFocused();
  await page.keyboard.press("Backspace");
  await expect(word).toHaveText("kitte");
});

test("a sentence is put together from its pieces, and put right", async ({ page }) => {
  await register(page);
  const question = {
    id: 1,
    type: "translation",
    zh: "士兵封锁了通往城市的道路。",
    chunks: ["to the city.", "blockaded", "The soldiers", "decanted", "the road"],
  };
  const sent = page.waitForRequest("**/answers");
  await change(page, { question });
  await pick(page, "cet4");
  const send = page.getByRole("button", { name: "提交" });
  await expect(send).toBeDisabled();
  for (const chunk of ["The soldiers", "decanted", "the road", "to the city."])
    await press(page, chunk);
  await expect(page.getByRole("button", { name: "decanted", exact: true })).toBeDisabled();
  // One taken out leaves a gap for the next.
  await press(page, "decanted，点击可取消");
  await expect(send).toBeDisabled();
  await press(page, "blockaded");
  await send.click();
  expect((await sent).postDataJSON()).toMatchObject({
    answer: { type: "translation", text: "The soldiers blockaded the road to the city." },
  });
});
