import { beforeAll, expect, test } from "vitest";
import { ok, refusal, visitor } from "../../../test/client.ts";
import { addLibrary, addWords, player, remembered, wordsOf } from "../../../test/fixtures.ts";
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

test("words come across are noted in a library that is there from the first on", async () => {
  const { api, id } = await player(builtIn.slice(0, 1));
  const [fresh, met] = await addWords(["heron", "egret"]);
  const later = new Date(Date.now() + 9 * 86_400_000);
  await db
    .insertInto("user_words")
    .values(remembered(id, met?.id ?? 0, { due_at: later }))
    .execute();
  const note = (wordId = 0) => {
    const param = { id: String(wordId) };
    return ok(api.libraries.notebook[":id"].$put({ param }));
  };
  const noted = async (word: string) =>
    (await ok(api.words.look.$get({ query: { word } }))).map((sense) => sense.noted);

  expect(await noted("heron")).toEqual([false]);
  // The first ones both at once, and one of them again.
  await Promise.all([note(fresh?.id), note(met?.id), note(fresh?.id)]);
  expect([await noted("heron"), await noted("egret")]).toEqual([[true], [true]]);
  const own = (await ok(api.libraries.$get())).filter((library) => library.tag === null);
  expect(own).toMatchObject([{ name: "生词本", words: 2, position: 1 }]);

  // One they have met comes back at once.
  expect(await ok(api.me.$get())).toMatchObject({ due: 1 });

  // But not again when the request is, after they have been asked about it.
  await db.updateTable("user_words").set({ due_at: later }).where("user_id", "=", id).execute();
  await note(met?.id);
  expect(await ok(api.me.$get())).toMatchObject({ due: 0 });

  // It stays as they leave it.
  await ok(api.libraries.selected.$put({ json: { ids: builtIn.slice(0, 1) } }));
  await note(fresh?.id);
  expect((await ok(api.libraries.$get())).filter((l) => l.position !== null)).toHaveLength(1);

  const guest = visitor();
  await ok(guest.auth.guest.$post());
  const param = { id: String(fresh?.id) };
  expect(await refusal(guest.libraries.notebook[":id"].$put({ param }))).toBe("403 account_needed");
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
