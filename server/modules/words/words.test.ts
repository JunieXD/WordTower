import { expect, test } from "vitest";
import { ok, refusal, visitor } from "../../../test/client.ts";
import { addLibrary, addWords, player, remembered, wordsOf } from "../../../test/fixtures.ts";
import { questionOf } from "../../../test/play.ts";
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
  const met = (
    query: { only?: "due" | "going" | "firm"; after?: string; due?: string; q?: string } = {},
  ) => ok(api.words.met.$get({ query }));
  const all = await met();
  expect(all).toMatchObject({ counts: { due: 1, going: 2, firm: 1 }, more: false });
  expect(all.words.map(({ text, standing }) => [text, standing])).toEqual([
    [unchosen?.text, "going"],
    [due?.text, "due"],
    [soon?.text, "going"],
    [firm?.text, "firm"],
  ]);
  expect(all.words[1]).toMatchObject({ lapses: 2, meaning: `n. ${due?.text ?? ""}` });
  expect((await met({ only: "firm" })).words.map(({ text }) => text)).toEqual([firm?.text]);
  // Looked for by the word or by what it means.
  expect((await met({ q: due?.text.toUpperCase() ?? "" })).words.map(({ text }) => text)).toEqual([
    due?.text,
  ]);
  expect((await met({ q: `n. ${soon?.text ?? ""}`, only: "going" })).words.length).toBe(1);
  expect((await met({ q: `n. ${soon?.text ?? ""}`, only: "firm" })).words).toEqual([]);
  expect(await ok(api.me.$get())).toMatchObject({ due: all.counts.due, learned: 4 });

  // With no question about it answered, there is none to show; and nobody sees anyone else's.
  expect(await ok(api.words.met[":id"].$get({ param: { id: String(due?.id) } }))).toEqual([]);

  await db
    .insertInto("user_words")
    .values(many.map((word, i) => remembered(id, word.id, { due_at: days(40 + i) })))
    .execute();
  const first = await met();
  // Wherever one of them has gone since, the next page goes on after the last.
  await db
    .updateTable("user_words")
    .set({ due_at: days(200) })
    .where("user_id", "=", id)
    .where("word_id", "=", first.words[3]?.id ?? 0)
    .execute();
  const last = first.words.at(-1);
  const rest = await met({ after: String(last?.id), due: last?.dueAt ?? "" });
  expect([first.words.length, first.more, rest.more]).toEqual([50, true, false]);
  expect(new Set([...first.words, ...rest.words].map((word) => word.id)).size).toBe(61);
});

test("a word looked up in a question is kept, once in a while, and one looked up elsewhere isn't", async () => {
  const [word, , saw, asked] = await addWords(["glimpse", "saw", "see", "gleam"]);
  await db
    .insertInto("word_forms")
    .values({ form: "saw", word_id: saw?.id ?? 0 })
    .execute();
  const { api, id } = await player();
  const question = String(await questionOf("context", asked?.id));
  const look = (more: { question?: string }) =>
    ok(api.words.look.$get({ query: { word: "Glimpse", ...more } }));
  await look({});
  await look({ question: "999999" });
  await look({ question });
  await look({ question });
  // Which of the two it was nobody knows; and the one it asks about comes with the answer.
  await ok(api.words.look.$get({ query: { word: "saw", question } }));
  await ok(api.words.look.$get({ query: { word: "gleam", question } }));
  const kept = () => db.selectFrom("lookups").selectAll().where("user_id", "=", id).execute();
  expect(await kept()).toMatchObject([{ word_id: word?.id, question_id: Number(question) }]);
  // When the question comes back, it is another time.
  await db
    .updateTable("lookups")
    .set({ looked_at: days(-3) })
    .where("user_id", "=", id)
    .execute();
  await look({ question });
  expect((await kept()).length).toBe(2);
});

test("a word someone has met and looks up again is to be learned again, unless they were just asked", async () => {
  const { words } = await addLibrary("again", ["ember", "flint", "grove"]);
  const [forgotten, asked, another] = words;
  const { api, id } = await player();
  const question = String(await questionOf("context", another?.id));
  await db
    .insertInto("user_words")
    .values([
      remembered(id, forgotten?.id ?? 0, { due_at: days(60), stability: 60 }),
      remembered(id, asked?.id ?? 0, { due_at: days(60), last_review_at: new Date() }),
    ])
    .execute();
  const standing = async () => {
    const { words: met } = await ok(api.words.met.$get({ query: {} }));
    return Object.fromEntries(met.map((word) => [word.text, [word.standing, word.lapses]]));
  };
  expect(await standing()).toEqual({ ember: ["firm", 0], flint: ["firm", 0] });
  const look = (word: string) => ok(api.words.look.$get({ query: { word, question } }));
  await look("ember");
  await look("ember");
  await look("flint");
  expect(await standing()).toEqual({ ember: ["going", 1], flint: ["firm", 0] });
  const { due_at } = await db
    .selectFrom("user_words")
    .select("due_at")
    .where("user_id", "=", id)
    .where("word_id", "=", forgotten?.id ?? 0)
    .executeTakeFirstOrThrow();
  expect(due_at.getTime()).toBeLessThan(days(2).getTime());
});
