import { beforeAll, expect, test } from "vitest";
import { ok, refusal } from "../../../test/client.ts";
import { addLibrary, addWords, player, wordsOf } from "../../../test/fixtures.ts";

const builtIn: number[] = [];
beforeAll(async () => {
  for (const tag of ["easy", "hard"]) builtIn.push((await addLibrary(tag, wordsOf(tag, 12))).id);
});

const nameOnly = (name: string) => ({ json: { name } });

test("the libraries someone learns from, in the order they chose them", async () => {
  const { api } = await player();
  const [first = 0, second = 0] = builtIn;
  const list = await ok(api.libraries.selected.$put({ json: { ids: [second, first, second] } }));
  expect(list.filter((l) => l.position !== null).map((l) => l.id)).toEqual([second, first]);
  expect(await ok(api.libraries.$get())).toEqual(list);
  await ok(api.libraries.selected.$put({ json: { ids: [] } }));
  expect((await ok(api.libraries.$get())).every((l) => l.position === null)).toBe(true);
});

test("a library of one's own, from start to end", async () => {
  const { api } = await player();
  const words = await addWords(["cat", "dog", "cow"]);
  const [cat, dog, cow] = words.map((word) => word.id);
  const { id } = await ok(api.libraries.$post(nameOnly("动物")));
  const param = { id: String(id) };
  const save = (wordIds: (number | undefined)[]) =>
    ok(
      api.libraries[":id"].$put({
        param,
        json: {
          name: "动物们",
          wordIds: wordIds.filter((w) => w !== undefined),
        },
      }),
    );
  await save([cat, dog]);
  await save([dog, cow, 999_999]);
  const saved = await ok(api.libraries[":id"].$get({ param }));
  expect(saved).toMatchObject({ name: "动物们" });
  expect(saved.words.map((word) => word.text)).toEqual(["cow", "dog"]);
  await ok(api.libraries[":id"].$delete({ param }));
  expect(await refusal(api.libraries[":id"].$get({ param }))).toBe("404 not_found");
});

test("nobody gets at anyone else's, nor changes a built-in one", async () => {
  const [owner, other] = [await player(), await player()];
  const { id } = await ok(owner.api.libraries.$post(nameOnly("秘密")));
  const change = { name: "x", wordIds: [] };
  for (const libraryId of [id, builtIn[0] ?? 0]) {
    const param = { id: String(libraryId) };
    const { libraries } = other.api;
    expect(await refusal(libraries[":id"].$get({ param }))).toBe("404 not_found");
    expect(await refusal(libraries[":id"].$put({ param, json: change }))).toBe("404 not_found");
    expect(await refusal(libraries[":id"].$delete({ param }))).toBe("404 not_found");
  }
  expect(await refusal(other.api.libraries.selected.$put({ json: { ids: [id] } }))).toBe(
    "404 not_found",
  );
  expect((await ok(other.api.libraries.$get())).map((l) => l.name)).not.toContain("秘密");
});
