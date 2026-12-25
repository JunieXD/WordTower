import { expect, test } from "vitest";
import { addQuestion } from "../../../test/fixtures.ts";
import { db } from "../../platform/db.ts";
import { chunksOf, othersFor } from "./sentence.ts";

test.each([
  ["The soldiers [[blockaded]] the road to the city.", "the road", "to the city."],
  // By itself an adverb would go before the verb as well as after it.
  ["The wolf quietly [[prowled]] along the edge of the woods.", "The wolf quietly", "[[prowled]]"],
  ["Grandma [[embraced]] her granddaughter tightly at the station.", "tightly at the", "station."],
  ["She often comes to her for [[help]].", "She often comes", "to her"],
  ['He stepped on a nail and cried, "[[Ouch]]!"', "and cried,", '"[[Ouch]]!"'],
  ["Please write your [[spouse]]'s name on this form.", "[[spouse]]'s", "name"],
])("%s", (en, ...some) => {
  const chunks = chunksOf(en);
  expect(chunks.join(" ")).toBe(en);
  expect(chunks).toEqual(expect.arrayContaining(some));
});

// A word with a sentence about it.
const add = async (text: string, meaning: string, en: string, zh = "一句话。") => {
  const { id } = await db
    .insertInto("words")
    .values({ text, phonetic: "", meaning, easy: true })
    .returning("id")
    .executeTakeFirstOrThrow();
  return addQuestion("translation", [id], { zh, en });
};

test("words are mixed in that look like the right one and mean something else", async () => {
  await add("bake", "vt. 烤", "She [[baked]] a cake.");
  await add("window", "n. 窗", "The [[windows]] were open.");
  await add("strengthen", "vt. 加强, 巩固", "He [[strengthened]] his arms.");
  await add("postpone", "vt. 推迟", "They [[postponed]] the game.");
  await add("fix", "vt. 固定", "He [[fixed]] it to the wall.");
  await add("paint", "vt. 画, 粉刷", "She [[painted]] the door.");
  const content = { zh: "工人们加固了旧桥。", en: "The workers [[reinforced]] the old bridge." };
  const id = await add("reinforce", "vt. 加强, 增援", content.en, content.zh);
  const word = { text: "reinforce", meaning: "vt. 加强, 增援" };
  const others = await othersFor(db, id, content, word);
  expect(others).toEqual(["painted", "fixed", "postponed"]);
  expect(await othersFor(db, id, content, word)).toEqual(others);
});
