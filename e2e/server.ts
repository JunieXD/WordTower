// The built site on a database of its own, made anew: 60 words that mean nothing, whose right
// answers the tests can tell (test/fixtures.ts).
import { adminQuery, databaseUrl } from "../test/database.ts";

const NAME = "wordtower_e2e";
await adminQuery(`DROP DATABASE IF EXISTS ${NAME} WITH (FORCE)`);
await adminQuery(`CREATE DATABASE ${NAME}`);
Object.assign(process.env, {
  DATABASE_URL: databaseUrl(NAME),
  PUBLIC_URL: "http://localhost:3100",
  PORT: "3100",
});

const { migrate } = await import("../server/platform/migrate.ts");
await migrate();
const { addLibrary, addQuestion, addWords, wordsOf } = await import("../test/fixtures.ts");
for (const [tag, stem] of [
  ["zk", "middle"],
  ["gk", "high"],
  ["cet4", "four"],
  ["cet6", "six"],
  ["ky", "grad"],
] as const)
  await addLibrary(tag, wordsOf(stem, 60));
// Four words that are asked about only together.
const { words } = await addLibrary("cloze", wordsOf("cloze", 12));
const four = words.slice(0, 4);
await addQuestion(
  "cloze",
  four.map((word) => word.id),
  { text: four.map((word) => `Then [[${word.text}]] came in.`).join(" "), zh: "来了四个。" },
);
// One that stands in the stories, but that nothing asks about.
await addWords(["a"], false);
await import("../server/main.ts");
