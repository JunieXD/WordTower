// Writes questions for the exam words into data/bank/, picking up where it left off:
//   node --env-file=.env scripts/fill.ts <pairs|contexts|cloze> <core|all> [most credits to spend]
// `core` is 中考、高考、四级、六级、考研. One request at a time, like everything that uses the model, so
// a thousand words take most of a day. Nothing runs this by itself.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { z } from "zod";
import { LlmError } from "../server/platform/llm.ts";
import { worthAsking } from "../server/modules/questions/words.ts";
import { ContextGuess } from "../shared/schemas.ts";
import { type Checked, checkCloze, checkContext, checkTranslation } from "./check.ts";
import { entryOf, hardWordsIn, readWords, type WordRow } from "./lexicon.ts";
import { spent } from "./model.ts";
import { writeCloze, writeContexts, writePairs } from "./write.ts";

const CORE = ["zk", "gk", "cet4", "cet6", "ky"];
const DIR = "data/bank";
const [kind = "pairs", scope = "core", most = "3000"] = process.argv.slice(2);
mkdirSync(DIR, { recursive: true });

const Kept = z.object({ type: z.string(), words: z.array(z.string()), content: z.unknown() });
function read(file: string) {
  if (!existsSync(file)) return [];
  return readFileSync(file, "utf8")
    .split("\n")
    .filter(Boolean)
    .map((line) => Kept.parse(JSON.parse(line)));
}
const files = {
  context: `${DIR}/context.jsonl`,
  translation: `${DIR}/translation.jsonl`,
  cloze: `${DIR}/cloze.jsonl`,
};
const keep = (type: keyof typeof files, words: string[], content: object) =>
  appendFileSync(files[type], `${JSON.stringify({ type, words, content })}\n`);

const rows = readWords();
const hardWords = hardWordsIn(rows);
const wanted = rows.filter(
  (row) =>
    row.tags.length > 0 &&
    worthAsking(row.meaning, row.rank) &&
    (scope === "all" || row.tags.some((tag) => CORE.includes(tag))),
);

const stats = { kept: 0, dropped: 0, reasons: new Map<string, number>() };
const start = Date.now();
function drop(why: string) {
  stats.dropped++;
  const reason = why.split("：")[0] ?? why;
  stats.reasons.set(reason, (stats.reasons.get(reason) ?? 0) + 1);
}
function report(left: number) {
  const minutes = (Date.now() - start) / 60_000;
  const reasons = [...stats.reasons].sort((a, b) => b[1] - a[1]).slice(0, 6);
  console.log(
    `${new Date().toLocaleTimeString()} ${kind}/${scope} 剩 ${left} 留 ${stats.kept} 弃 ${stats.dropped} ${spent.credits.toFixed(0)} credits ${minutes.toFixed(0)} 分钟 ${reasons.map(([why, n]) => `${why}×${n}`).join(" ")}`,
  );
}

async function work<T>(queue: T[], job: (item: T) => Promise<void>) {
  let left = queue.length;
  for (const item of queue) {
    if (spent.credits > Number(most)) break;
    try {
      await job(item);
    } catch (error) {
      if (!(error instanceof LlmError)) throw error;
      drop(error.message);
    }
    if (--left % 25 === 0) report(left);
  }
  report(left);
}

function settle(type: keyof typeof files, words: string[], checked: Checked<object>) {
  if (checked.ok) {
    stats.kept++;
    keep(type, words, checked.content);
  } else drop(checked.why);
}

function groups(list: WordRow[], size: number) {
  return Array.from({ length: Math.ceil(list.length / size) }, (_, i) =>
    list.slice(i * size, (i + 1) * size),
  );
}

const have = {
  context: Map.groupBy(read(files.context), (q) => q.words[0] ?? ""),
  translation: new Set(read(files.translation).map((q) => q.words[0])),
  cloze: new Set(read(files.cloze).flatMap((q) => q.words)),
};

const draftFor = <T extends { word: string }>(drafts: T[], row: WordRow) =>
  drafts.find((draft) => draft.word.toLowerCase() === row.text.toLowerCase());

if (kind === "pairs") {
  const missing = wanted.filter(
    (row) => !have.context.has(row.text) || !have.translation.has(row.text),
  );
  await work(groups(missing, 4), async (group) => {
    const drafts = await writePairs(group.map(entryOf));
    for (const row of group) {
      const draft = draftFor(drafts, row);
      if (!draft) {
        drop("漏写");
        continue;
      }
      if (!have.context.has(row.text)) {
        settle("context", [row.text], await checkContext(draft, entryOf(row), hardWords));
      }
      if (!have.translation.has(row.text)) {
        settle("translation", [row.text], await checkTranslation(draft, entryOf(row)));
      }
    }
  });
}

if (kind === "contexts") {
  const once = wanted.filter((row) => have.context.get(row.text)?.length === 1);
  await work(groups(once, 5), async (group) => {
    const drafts = await writeContexts(
      group.map((row) => ({
        ...entryOf(row),
        used: (have.context.get(row.text) ?? []).map((q) => ContextGuess.parse(q.content).meaning),
      })),
    );
    for (const row of group) {
      const draft = draftFor(drafts, row);
      if (draft) {
        settle("context", [row.text], await checkContext(draft, entryOf(row), hardWords));
      } else drop("漏写");
    }
  });
}

if (kind === "cloze") {
  // Four words of one library that haven't been together, apart in the list so they differ.
  const tags = scope === "all" ? [...CORE, "ielts", "toefl", "gre"] : CORE;
  const queue = tags
    .flatMap((tag) => {
      const list = wanted.filter((row) => row.tags.includes(tag) && !have.cloze.has(row.text));
      const step = Math.ceil(list.length / 4);
      return Array.from({ length: Math.min(step, Number(process.env.PER_TAG ?? 100)) }, (_, i) =>
        [0, 1, 2, 3].flatMap((k) => list[i + k * step] ?? []),
      );
    })
    .filter((group) => group.length === 4);
  await work(queue, async (group) => {
    const entries = group.map(entryOf);
    const words = group.map((row) => row.text);
    settle("cloze", words, await checkCloze(await writeCloze(entries), entries, hardWords));
  });
}
