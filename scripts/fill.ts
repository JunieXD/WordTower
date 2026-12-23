// Writes questions for the exam words into data/bank/, picking up where it left off:
//   node --env-file=.env scripts/fill.ts <pairs|contexts|cloze> <core|all> [most credits to spend]
// `core` is 中考、高考、四级、六级、考研. The server writes questions the same way for the words people
// add to libraries of their own (server/modules/questions/fill.ts).
import { appendFileSync, existsSync, mkdirSync, readFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { z } from "zod";
import { LlmError } from "../server/platform/llm.ts";
import { checkCloze, checkContext, checkTranslation } from "../server/modules/questions/check.ts";
import { writeCloze, writeContexts, writePairs } from "../server/modules/questions/write.ts";
import { worthAsking } from "../server/modules/questions/words.ts";
import { ContextGuess } from "../shared/schemas.ts";
import { entryOf, hardWordsIn, readWords, type WordRow } from "./lexicon.ts";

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

const stats = { calls: 0, kept: 0, dropped: 0, credits: 0, reasons: new Map<string, number>() };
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
    `${new Date().toLocaleTimeString()} ${kind}/${scope} 剩 ${left} 留 ${stats.kept} 弃 ${stats.dropped} ${stats.credits.toFixed(0)} credits ${minutes.toFixed(0)} 分钟 ${reasons.map(([why, n]) => `${why}×${n}`).join(" ")}`,
  );
}

// Three at a time, waiting longer and longer while the model is busy.
async function work<T>(queue: T[], job: (item: T) => Promise<number>) {
  let wait = 2_000;
  async function worker() {
    for (let item = queue.shift(); item !== undefined; item = queue.shift()) {
      if (stats.credits > Number(most)) return;
      try {
        stats.credits += await job(item);
        wait = 2_000;
      } catch (error) {
        if (!(error instanceof LlmError)) throw error;
        if (error.busy) {
          queue.push(item);
          await sleep(wait);
          wait = Math.min(wait * 2, 120_000);
        } else drop(error.message.split("：")[0] ?? "");
      }
      if (++stats.calls % 25 === 0) report(queue.length);
    }
  }
  await Promise.all([worker(), worker(), worker()]);
  report(queue.length);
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

if (kind === "pairs") {
  const missing = wanted.filter(
    (row) => !have.context.has(row.text) || !have.translation.has(row.text),
  );
  await work(groups(missing, 4), async (group) => {
    const { drafts, credits } = await writePairs(group.map(entryOf));
    await Promise.all(
      group.map(async (row) => {
        const draft = drafts.find((d) => d.word.toLowerCase() === row.text.toLowerCase());
        if (!draft) return drop("漏写");
        const [context, translation] = await Promise.all([
          have.context.has(row.text) ? null : checkContext(draft, entryOf(row), hardWords),
          have.translation.has(row.text) ? null : checkTranslation(draft, entryOf(row)),
        ]);
        if (context?.ok) keep("context", [row.text], context.content);
        if (translation?.ok) keep("translation", [row.text], translation.content);
        for (const checked of [context, translation]) {
          if (checked?.ok) stats.kept++;
          else if (checked) drop(checked.why);
        }
      }),
    );
    return credits;
  });
}

if (kind === "contexts") {
  const once = wanted.filter((row) => have.context.get(row.text)?.length === 1);
  await work(groups(once, 5), async (group) => {
    const entries = group.map((row) => ({
      ...entryOf(row),
      used: (have.context.get(row.text) ?? []).map((q) => ContextGuess.parse(q.content).meaning),
    }));
    const { drafts, credits } = await writeContexts(entries);
    await Promise.all(
      group.map(async (row) => {
        const draft = drafts.find((d) => d.word.toLowerCase() === row.text.toLowerCase());
        if (!draft) return drop("漏写");
        const checked = await checkContext(draft, entryOf(row), hardWords);
        if (!checked.ok) return drop(checked.why);
        stats.kept++;
        keep("context", [row.text], checked.content);
      }),
    );
    return credits;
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
    const { draft, credits } = await writeCloze(entries);
    const checked = await checkCloze(draft, entries, hardWords);
    if (checked.ok) {
      stats.kept++;
      keep(
        "cloze",
        group.map((row) => row.text),
        checked.content,
      );
    } else drop(checked.why);
    return credits;
  });
}
