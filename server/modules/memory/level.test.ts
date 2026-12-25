import { expect, test } from "vitest";
import { levelFrom, type Sight } from "./level.ts";

const several = (count: number, sight: Sight) => Array.from({ length: count }, () => sight);

// How someone does who knows every other word of this rank: of the words they know they are fast with
// two in five, and of those they don't they guess every other one.
function sightsAt(level: number) {
  return [0.25, 0.5, 1, 2, 4].flatMap((times) => {
    const rank = level * times;
    const known = 20 / (1 + times ** 2.2);
    const guessed = (20 - known) / 2;
    return [
      ...several(Math.round(known * 0.4), { rank, how: "known" }),
      ...several(Math.round(known * 0.6 + guessed), { rank, how: "right" }),
      ...several(Math.round(guessed), { rank, how: "wrong" }),
    ];
  });
}

test("where someone stands is found from the words they met, and new ones come from beyond that", () => {
  for (const level of [1200, 4000, 12_000]) {
    const { reach, right } = levelFrom(sightsAt(level));
    expect(reach / level).toBeGreaterThan(1.5);
    expect(reach / level).toBeLessThan(2.3);
    // Of the new ones they get about six in ten right, and nearly all of the common ones.
    expect(right(reach)).toBeCloseTo(0.6, 1);
    expect(right(level / 5)).toBeGreaterThan(0.93);
  }
});

test("the first answers tell more than later ones, and one with a hint nothing", () => {
  const start = levelFrom([]).reach;
  const known: Sight = { rank: 3000, how: "known" };
  const moved = (sights: Sight[]) => levelFrom([...sights, known]).reach / levelFrom(sights).reach;
  expect(moved([])).toBeGreaterThan(moved(sightsAt(3000)));
  expect(moved(sightsAt(3000))).toBeGreaterThan(1);
  expect(levelFrom([{ rank: 3000, how: "wrong" }]).reach).toBeLessThan(start);
  expect(levelFrom([{ rank: 3000, how: "partly" }]).reach).toBeCloseTo(start);
});

test("someone is the likelier to have known a word the more common it is and the faster they were", () => {
  const { knew } = levelFrom(sightsAt(4000));
  const chances = [
    knew({ rank: 8000, how: "wrong" }),
    knew({ rank: 8000, how: "right" }),
    knew({ rank: 4000, how: "right" }),
    knew({ rank: 1000, how: "right" }),
  ];
  expect(chances).toEqual(chances.toSorted((a, b) => a - b));
  expect(chances[0]).toBeLessThan(0.05);
  expect(chances[3]).toBeGreaterThan(0.9);
  expect(knew({ rank: 4000, how: "known" })).toBeGreaterThan(knew({ rank: 4000, how: "right" }));
});
