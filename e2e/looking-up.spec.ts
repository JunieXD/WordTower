import { expect } from "@playwright/test";
import { z } from "zod";
import { answer, pick, press, register, test } from "./steps.ts";

test("a word is looked up in the story, the one asked about only afterwards", async ({ page }) => {
  await register(page);
  await pick(page, "cet4");
  await expect(page.getByText("点击不认识的单词可以查看释义。")).toBeVisible();
  const word = page.locator("mark").first();
  const box = page.locator("output.window");
  await word.click();
  await expect(box).toHaveText("作答后才能查看这个单词的释义。");
  await page.keyboard.press("Escape");
  await expect(box).toBeHidden();
  await page.locator("[data-word]").first().click();
  await expect(box).toHaveText("词典未收录，可能是专有名词。");
  await answer(page, false);
  await word.click();
  await expect(box).toContainText(/^four\w+.*n\. four\w+$/);
  await box.getByRole("button", { name: /^将 four\w+ 加入生词本$/ }).click();
  await expect(box.getByRole("button", { name: /已在生词本中$/ })).toBeVisible();

  // It is among the words they have met, to be asked about soon because it was noted.
  await page.goto("/words");
  await expect(page.getByRole("main").getByRole("listitem")).toContainText(/^four.*待复习/);
  // With the story they met it in.
  await page.getByRole("listitem").getByText("待复习").last().click({ force: true });
  await expect(page.getByRole("article")).toContainText(
    /回答错误.*Here is a four\w+\..*你的选择：/,
  );
  await page.getByRole("link", { name: /已掌握$/ }).click();
  await expect(page.getByText(/复习间隔超过三周的单词会显示在这里。$/)).toBeVisible();
  // They learn from their notebook as from any library.
  await page.goto("/library");
  await expect(page.getByRole("button", { name: "学习中：生词本" })).toBeVisible();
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
  await page.route("**/api/words/look?word=made*", (route) =>
    route.fulfill({ json: [{ id: 1, text: "make", phonetic: "", meaning: "v. 做" }] }),
  );
  await pick(page, "cet4");
  await page.locator("[data-word]").getByText("made", { exact: true }).click();
  await expect(page.getByText("作答后才能查看这个单词的释义。")).toBeVisible();
});

test("a word known well isn't asked about any more, until that is taken back", async ({ page }) => {
  await register(page);
  await pick(page, "cet4");
  await answer(page, true);
  await press(page, "熟知");
  await expect(page.getByText(/^已标为熟知/)).toBeVisible();
  await page.goto("/words?only=firm");
  const word = page.getByRole("main").getByRole("listitem");
  await expect(word).toContainText("熟知");
  await page.getByRole("button", { name: /的全部释义$/ }).click();
  await word.getByRole("button", { name: "熟知", pressed: true }).click();
  await expect(page.getByText("已恢复复习")).toBeVisible();
  await expect(word).toContainText(/一天内复习|天后复习/);
});
