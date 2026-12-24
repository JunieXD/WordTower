import { expect } from "@playwright/test";
import { z } from "zod";
import { answer, pick, register, test } from "./steps.ts";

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
  await box.getByRole("button", { name: /^把 four\w+ 记到生词本$/ }).click();
  await expect(box.getByRole("button", { name: /在生词本里$/ })).toBeVisible();

  // It is among the words they have met, to be asked about soon because it was noted.
  await page.goto("/words");
  await expect(page.getByRole("main").getByRole("listitem")).toContainText(/^four.*该复习了/);
  // With the story they met it in.
  await page.getByText("该复习了").click({ force: true });
  await expect(page.getByRole("article")).toContainText(/没答对.*Here is a four\w+\..*你选了/);
  await page.getByRole("link", { name: /记牢了$/ }).click();
  await expect(page.getByText("隔三周还忘不掉的词会到这里来。")).toBeVisible();
  // They learn from their notebook as from any library.
  await page.goto("/library");
  await expect(page.getByRole("button", { name: "在背：生词本" })).toBeVisible();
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
