import { execFile } from "node:child_process";
import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, expect, test } from "vitest";
import { db } from "../server/platform/db.ts";

// The script itself, on a small dictionary and bank of its own.
let folder = "";
beforeAll(async () => {
  folder = await mkdtemp(join(tmpdir(), "seed-"));
  await mkdir(join(folder, "data/bank"), { recursive: true });
});
afterAll(() => rm(folder, { recursive: true }));

const lines = (rows: object[]) => rows.map((row) => `${JSON.stringify(row)}\n`).join("");
const word = (text: string, forms: string[] = []) => ({
  text,
  phonetic: "",
  meaning: `n. ${text}`,
  rank: 2000,
  tags: ["zk"],
  forms,
});
const story = (about: string, meaning: string) => ({
  type: "context",
  words: [about],
  content: { story: `A [[${about}]].`, meaning, distractors: ["甲", "乙", "丙"], why: "" },
});

async function seed(words: object[], stories: object[]) {
  await writeFile(join(folder, "data/words.jsonl"), lines(words));
  await writeFile(join(folder, "data/bank/context.jsonl"), lines(stories));
  await promisify(execFile)(process.execPath, [join(import.meta.dirname, "seed.ts")], {
    cwd: folder,
  });
}

// What is asked about each word, in order, and what is there but not asked any more.
async function asked() {
  const rows = await db
    .selectFrom("question_words as qw")
    .innerJoin("words as w", "w.id", "qw.word_id")
    .innerJoin("questions as q", "q.id", "qw.question_id")
    .select(["w.text", "q.content", "qw.retired"])
    .orderBy("w.text")
    .orderBy("qw.place")
    .execute();
  const of = (retired: boolean) =>
    rows
      .filter((row) => row.retired === retired)
      .map(
        ({ text, content }) =>
          `${text} ${/"meaning": ?"(.)/.exec(JSON.stringify(content))?.[1] ?? ""}`,
      );
  return { now: of(false), before: of(true) };
}
const inLibrary = async () =>
  (
    await db
      .selectFrom("library_words as lw")
      .innerJoin("words as w", "w.id", "lw.word_id")
      .select("w.text")
      .orderBy("w.text")
      .execute()
  ).map((row) => row.text);

test("the database follows the dictionary and the bank", { timeout: 30_000 }, async () => {
  const words = [word("apple", ["applez"]), word("pear"), word("the")];
  await seed(words, [story("apple", "一"), story("pear", "二"), story("apple", "三")]);
  expect(await asked()).toEqual({ now: ["apple 一", "apple 三", "pear 二"], before: [] });
  // Nothing asks about "the", so it isn't there to be learned.
  expect(await inLibrary()).toEqual(["apple", "pear"]);

  // Someone has had the one about the pear.
  const pear = await db
    .selectFrom("question_words as qw")
    .innerJoin("words as w", "w.id", "qw.word_id")
    .select("qw.question_id")
    .where("w.text", "=", "pear")
    .executeTakeFirstOrThrow();
  const { id: user_id } = await db
    .insertInto("users")
    .defaultValues()
    .returning("id")
    .executeTakeFirstOrThrow();
  await db
    .insertInto("runs")
    .values({ user_id, ...pear, hp: 1, enemy_hp: 1, enemy_max_hp: 1, enemy_attack: 1 })
    .execute();

  const less = [word("apple", ["appled"]), word("pear"), word("the")];
  await seed(less, [story("apple", "三"), story("apple", "四")]);
  expect(await asked()).toEqual({ now: ["apple 三", "apple 四"], before: ["apple 一", "pear 二"] });
  expect(await inLibrary()).toEqual(["apple"]);
  expect((await db.selectFrom("word_forms").select("form").execute()).map((f) => f.form)).toEqual([
    "appled",
  ]);

  // The next time what nobody had is gone for good, and what is in the bank again is asked again.
  await seed(less, [story("apple", "三"), story("apple", "四"), story("the", "五")]);
  expect(await asked()).toEqual({
    now: ["apple 三", "apple 四", "the 五"],
    before: ["pear 二"],
  });
  expect(await inLibrary()).toEqual(["apple", "the"]);
  await seed(less, [story("apple", "三"), story("pear", "二")]);
  expect(await asked()).toEqual({
    now: ["apple 三", "pear 二"],
    before: ["apple 四", "the 五"],
  });
});
