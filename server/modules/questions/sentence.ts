import { sql } from "kysely";
import { markedWords } from "../../../shared/question.ts";
import type { Translation } from "../../../shared/schemas.ts";
import type { Executor } from "../../platform/db.ts";
import { tokens } from "./words.ts";

// A sentence to put together: the pieces it is cut into, and words that don't belong among them.

const listOf = (words: string) => new Set(words.split(/\s+/));
const DETERMINERS = listOf(
  `a an the my your his her its our their this that these those some any no every each another both
  all two three four five many much few several`,
);
const PREPOSITIONS = listOf(
  `of in on at to for from with by about into onto over under between among through during before
  after against without within around near behind across along toward towards upon like as than`,
);
const OTHERS = listOf(
  `and or but so when while because if where who which he she it i we they you there is are was were
  be been being am will would can could may might must should shall do does did has have had not
  very too more most`,
);
const ADVERBS = listOf(
  "always often never usually sometimes also still just already soon almost even quite really",
);

const bare = (token: string) => token.toLowerCase().replace(/[^a-z]/g, "");
const isAdverb = (token: string) => ADVERBS.has(bare(token)) || bare(token).endsWith("ly");
// Whether it says little without the word after it.
const leans = (token: string) =>
  [DETERMINERS, PREPOSITIONS, OTHERS].some((list) => list.has(bare(token))) || isAdverb(token);
const endsHere = (token: string) => /[.,;:!?”"—]$/.test(token);
const isMarked = (token: string) => token.includes("[[");

const LONGEST = 3;

// Four to eight pieces mostly. The word it is about is one by itself, still marked. An adverb stays
// with the word next to it: by itself it would go in several places, of which only one is right.
export function chunksOf(en: string) {
  const chunks: string[][] = [];
  let chunk: string[] = [];
  function close() {
    if (chunk.length > 0) chunks.push(chunk);
    chunk = [];
  }
  const all = en.split(" ");
  for (const [i, token] of all.entries()) {
    if (isMarked(token)) {
      const last = chunks.at(-1);
      if (last && chunk.every(isAdverb) && !last.some((one) => endsHere(one) || isMarked(one))) {
        last.push(...chunk);
        chunk = [];
      }
      close();
      chunks.push([token]);
      continue;
    }
    chunk.push(token);
    // "to her | for help"
    const complete = DETERMINERS.has(bare(token)) && PREPOSITIONS.has(bare(all[i + 1] ?? ""));
    if (endsHere(token) || chunk.length === LONGEST || !leans(token) || complete) close();
  }
  close();
  return chunks.map((words) => words.join(" "));
}

const MIXED_IN = 3;
// How many questions away to look for them: the bank goes by how common words are.
const NEAR = 200;

const isName = (word: string) => /^\p{Lu}/u.test(word);
const kindOf = (meaning: string) => /^(?:adv|[a-z])/.exec(meaning)?.[0];
const endingOf = (text: string) => /(?:ed|ing|s)$/.exec(text)?.[0];
// Any two characters that stand together. Words that mean nearly the same mostly share some: 加强、增援
// and 加强、巩固.
function pairsIn(chinese: string) {
  const pairs = new Set<string>();
  for (const [run] of chinese.matchAll(/\p{Script=Han}+/gu))
    for (let i = 0; i === 0 || i + 1 < run.length; i++) pairs.add(run.slice(i, i + 2));
  return pairs;
}

// Words to take for the one a sentence is about: about as common, of the same kind and in the same
// form as far as there are any, and none that would do as well. Always the same for a question.
export async function othersFor(
  executor: Executor,
  id: number,
  { zh, en }: Translation,
  word: { text: string; meaning: string },
) {
  const { rows } = await sql<{ word: string; form: string; meaning: string }>`
    SELECT w.text AS word, substring(q.content->>'en' FROM '\\[\\[(.+?)\\]\\]') AS form, w.meaning
    FROM questions q
    JOIN question_words qw ON qw.question_id = q.id
    JOIN words w ON w.id = qw.word_id
    WHERE q.type = 'translation' AND q.content->>'en' LIKE '%[[%'
      AND q.id BETWEEN ${id - NEAR} AND ${id + NEAR}
    ORDER BY abs(q.id - ${id}), q.id`.execute(executor);
  const [mine = ""] = markedWords(en);
  const there = new Set(tokens(en));
  const meant = pairsIn(`${zh}\n${word.meaning}`);
  const others = new Map<string, number>();
  for (const { word: text, form, meaning } of rows) {
    const other = isName(text) ? form : form.toLowerCase();
    const alike = [...pairsIn(meaning)].some((pair) => meant.has(pair));
    if (alike || there.has(other.toLowerCase()) || others.has(other)) continue;
    others.set(
      other,
      4 * Number(isName(text) !== isName(word.text)) +
        2 * Number(endingOf(other) !== endingOf(mine)) +
        Number(kindOf(meaning) !== kindOf(word.meaning)),
    );
  }
  return [...others]
    .sort(([, a], [, b]) => a - b)
    .slice(0, MIXED_IN)
    .map(([other]) => other);
}
