import { expect, test } from "vitest";
import { dayOf, dayStart, nextDayStart } from "./day.ts";
import { levelOf } from "./level.ts";
import { inOrder, markedWords, pieces, unmarked } from "./question.ts";

test("the day turns at six in the morning in Shanghai", () => {
  expect(dayOf(new Date("2026-12-23T05:59:59+08:00"))).toBe("2026-12-22");
  expect(dayOf(new Date("2026-12-23T06:00:00+08:00"))).toBe("2026-12-23");
  expect(dayStart(new Date("2026-12-23T05:59:59+08:00"))).toEqual(
    new Date("2026-12-22T06:00:00+08:00"),
  );
  expect(nextDayStart(new Date("2026-12-23T05:59:59+08:00"))).toEqual(
    new Date("2026-12-23T06:00:00+08:00"),
  );
  expect(nextDayStart(new Date("2026-12-23T06:00:00+08:00"))).toEqual(
    new Date("2026-12-24T06:00:00+08:00"),
  );
});

test("each level takes 20 more than the last", () => {
  expect(levelOf(0)).toEqual({ level: 1, exp: 0, need: 100 });
  expect(levelOf(99)).toEqual({ level: 1, exp: 99, need: 100 });
  expect(levelOf(230)).toEqual({ level: 3, exp: 10, need: 140 });
});

test("of a sentence as many words as can be are right, in their order", () => {
  const right = "He sat on the old chair".split(" ");
  const fits = (mine: string) => inOrder(mine.split(" "), right).map(Number).join("");
  expect(fits("He sat on the old chair")).toBe("111111");
  expect(fits("He sat on the young chair")).toBe("111101");
  expect(fits("on the old chair He sat")).toBe("111100");
  expect(fits("the He old sat on the chair")).toBe("0101111");
  expect(fits("nothing of it")).toBe("000");
});

test("marks in a text", () => {
  const text = "[[Dogs]] bark; the dog [[barks]].";
  expect(markedWords(text)).toEqual(["Dogs", "barks"]);
  expect(unmarked(text)).toBe("Dogs bark; the dog barks.");
  expect(pieces(text)).toEqual([
    { text: "Dogs", marked: true },
    { text: " bark; the dog ", marked: false },
    { text: "barks", marked: true },
    { text: ".", marked: false },
  ]);
});
