import { beforeAll, expect, test } from "vitest";
import { ok, refusal, visitor } from "../../../test/client.ts";
import { addLibrary, addWords, player, wordsOf } from "../../../test/fixtures.ts";
import { questionOf } from "../../../test/play.ts";
import { MOST_LIBRARIES } from "../../../shared/limits.ts";
import { db } from "../../platform/db.ts";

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
  const save = (add: (number | undefined)[], remove: (number | undefined)[] = []) =>
    ok(
      api.libraries[":id"].$put({
        param,
        json: {
          name: "动物们",
          add: add.filter((word) => word !== undefined),
          remove: remove.filter((word) => word !== undefined),
        },
      }),
    );
  await save([cat, dog]);
  // What isn't mentioned stays, for it may have come in since the list was read.
  await save([cow, 999_999], [cat]);
  const saved = await ok(api.libraries[":id"].$get({ param }));
  expect(saved).toMatchObject({ name: "动物们" });
  expect(saved.words.map((word) => word.text)).toEqual(["cow", "dog"]);
  await ok(api.libraries[":id"].$delete({ param }));
  expect(await refusal(api.libraries[":id"].$get({ param }))).toBe("404 not_found");
});

test("the words someone looks up go into a notebook, there from the first of them on", async () => {
  const [, , , about] = await addWords(["heron", "egret", "stork", "crane"]);
  const question = String(await questionOf("context", about?.id));
  const guest = visitor();
  await ok(guest.auth.guest.$post());
  for (const { api } of [await player(builtIn.slice(0, 1)), { api: guest }]) {
    await ok(api.libraries.selected.$put({ json: { ids: builtIn.slice(0, 1) } }));
    const look = async (word: string, more: { question?: string } = { question }) =>
      (await ok(api.words.look.$get({ query: { word, ...more } }))).map((sense) => sense.noted);
    expect(await look("heron", {})).toEqual([false]);
    // The first ones both at once, and one of them again. What is asked about comes with the answer.
    expect(await Promise.all([look("heron"), look("egret")])).toEqual([[true], [true]]);
    expect([await look("heron"), await look("crane")]).toEqual([[true], [false]]);
    const own = async () =>
      (await ok(api.libraries.$get())).filter((library) => library.tag === null);
    expect(await own()).toMatchObject([{ name: "生词本", words: 2, position: 1 }]);

    // It stays as they leave it.
    await ok(api.libraries.selected.$put({ json: { ids: builtIn.slice(0, 1) } }));
    expect(await look("stork")).toEqual([true]);
    expect(await own()).toMatchObject([{ words: 3, position: null }]);
  }
});

test("a word is looked up all the same when there is no room to keep it", async () => {
  const { api, id } = await player();
  const [, about] = await addWords(["plover", "curlew"]);
  await db
    .insertInto("libraries")
    .values(Array.from({ length: MOST_LIBRARIES }, (_, i) => ({ owner_id: id, name: `${i}` })))
    .execute();
  const question = String(await questionOf("context", about?.id));
  const found = await ok(api.words.look.$get({ query: { word: "plover", question } }));
  expect(found).toMatchObject([{ meaning: "n. plover", noted: false }]);
});

test("nobody gets at anyone else's, nor changes a built-in one", async () => {
  const [owner, other] = [await player(), await player()];
  const { id } = await ok(owner.api.libraries.$post(nameOnly("秘密")));
  const change = { name: "x", add: [], remove: [] };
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
