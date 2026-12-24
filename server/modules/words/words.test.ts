import { expect, test } from "vitest";
import { ok, refusal, visitor } from "../../../test/client.ts";
import { addLibrary, addWords, player, remembered, wordsOf } from "../../../test/fixtures.ts";
import { db } from "../../platform/db.ts";

test("words are found by any of their forms", async () => {
  const { api } = await player();
  const [bite, , go] = await addWords(["bite", "bitter", "go"]);
  await addWords(["goat"]);
  await db
    .insertInto("word_forms")
    .values([
      { form: "went", word_id: go?.id ?? 0 },
      { form: "bit", word_id: bite?.id ?? 0 },
    ])
    .execute();
  const search = async (q: string) =>
    (await ok(api.words.$get({ query: { q } }))).map((word) => word.text);
  expect(await search("go")).toEqual(["go", "goat"]);
  expect(await search("Went")).toEqual(["go"]);
  await db.updateTable("words").set({ rank: 1 }).where("text", "=", "bitter").execute();
  expect(await search("bit")).toEqual(["bite", "bitter"]);
  expect(await search("tt")).toEqual(["bitter"]);
  expect(await search("%")).toEqual([]);
  await addWords(["foxglove", "outfox"]);
  expect(await search("fox")).toEqual(["foxglove", "outfox"]);
  const { found, missing } = await ok(
    api.words.recognize.$post({ json: { words: ["Went", "goat", "go", "qwerty"] } }),
  );
  expect(found.map((word) => word.text).sort()).toEqual(["go", "goat"]);
  expect(missing).toEqual(["qwerty"]);
});

test("a word in a story is looked up as it stands and as a form of another", async () => {
  const [left, leave] = await addWords(["left", "leave"]);
  await db
    .insertInto("word_forms")
    .values({ form: "left", word_id: leave?.id ?? 0 })
    .execute();
  await db
    .updateTable("words")
    .set({ rank: 1 })
    .where("id", "=", leave?.id ?? 0)
    .execute();
  const guest = visitor();
  const look = async (word: string) =>
    (await ok(guest.words.look.$get({ query: { word } }))).map(({ text }) => text);
  expect(await refusal(guest.words.look.$get({ query: { word: "left" } }))).toBe("401 signed_out");
  await ok(guest.auth.guest.$post());
  expect(await look("Left")).toEqual(["leave", left?.text]);
  expect(await look("leave's")).toEqual(["leave"]);
  expect(await look("Kenji")).toEqual([]);

  const [did] = await addWords(["do", "cafe", "can"]);
  await db
    .insertInto("word_forms")
    .values({ form: "did", word_id: did?.id ?? 0 })
    .execute();
  expect(await look("didn’t")).toEqual(["do"]);
  expect(await look("Can't")).toEqual(["can"]);
  expect(await look("café")).toEqual(["cafe"]);

  // All it can be, for the page to notice the one that is asked about.
  const [appalled, appal, appall] = await addWords(["appalled", "appal", "appall"]);
  await db
    .insertInto("word_forms")
    .values([appal, appall].map((word) => ({ form: "appalled", word_id: word?.id ?? 0 })))
    .execute();
  expect((await look("appalled")).sort()).toEqual([appal?.text, appall?.text, appalled?.text]);
});

const days = (n: number) => new Date(Date.now() + n * 86_400_000);

test("the words someone has met, by how they stand", async () => {
  const learned = await addLibrary("met", wordsOf("met", 60));
  const other = await addLibrary("unchosen", wordsOf("unchosen", 1));
  const { api, id } = await player([learned.id]);
  const [due, soon, firm, ...many] = learned.words;
  const [unchosen] = other.words;
  await db
    .insertInto("user_words")
    .values([
      remembered(id, due?.id ?? 0, { due_at: days(-1), stability: 90, lapses: 2 }),
      remembered(id, soon?.id ?? 0, { due_at: days(1) }),
      remembered(id, firm?.id ?? 0, { due_at: days(30), stability: 30 }),
      // Nobody asks about it as long as its library isn't chosen.
      remembered(id, unchosen?.id ?? 0, { due_at: days(-2) }),
    ])
    .execute();
  const met = (query: { only?: "due" | "going" | "firm"; skip?: string } = {}) =>
    ok(api.words.met.$get({ query }));
  const all = await met();
  expect(all).toMatchObject({ counts: { due: 1, going: 2, firm: 1 }, more: false });
  expect(all.words.map(({ text, standing }) => [text, standing])).toEqual([
    [unchosen?.text, "going"],
    [due?.text, "due"],
    [soon?.text, "going"],
    [firm?.text, "firm"],
  ]);
  expect(all.words[1]).toMatchObject({ lapses: 2, meaning: `n. ${due?.text ?? ""}是` });
  expect((await met({ only: "firm" })).words.map(({ text }) => text)).toEqual([firm?.text]);
  expect(await ok(api.me.$get())).toMatchObject({ due: all.counts.due, learned: 4 });

  // With no question about it answered, there is none to show; and nobody sees anyone else's.
  expect(await ok(api.words.met[":id"].$get({ param: { id: String(due?.id) } }))).toEqual([]);

  await db
    .insertInto("user_words")
    .values(many.map((word, i) => remembered(id, word.id, { due_at: days(40 + i) })))
    .execute();
  const first = await met();
  const rest = await met({ skip: String(first.words.length) });
  expect([first.words.length, first.more, rest.more]).toEqual([50, true, false]);
  expect(new Set([...first.words, ...rest.words].map((word) => word.id)).size).toBe(61);
});
