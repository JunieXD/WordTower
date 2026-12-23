import { readFileSync } from "node:fs";
import { z } from "zod";
import { type Entry, formsOf } from "../server/modules/questions/words.ts";

const Row = z.object({
  text: z.string(),
  phonetic: z.string(),
  meaning: z.string(),
  rank: z.number().nullable(),
  tags: z.array(z.string()),
  forms: z.array(z.string()),
});
export type WordRow = z.infer<typeof Row>;

// The dictionary made from ECDICT by scripts/words.py.
export function readWords(file = "data/words.jsonl") {
  return readFileSync(file, "utf8")
    .trimEnd()
    .split("\n")
    .map((line) => Row.parse(JSON.parse(line)));
}

// ECDICT writes sounds with whatever its keyboard had, and several ways of saying a word one after
// the other. The first of them, in the usual signs; nothing when it can't be made out.
export function phonetic(raw: string) {
  const [first = ""] = raw
    .replace(/\\+:/g, "ɜ:")
    .split(raw.includes("'") ? /;|\(\?|[,.]\s|,(?=')/ : /[;,.]|\(\?/)
    .map((part) => part.trim())
    .filter((part) => part !== "");
  const sound = first
    .replace(/[ә]/g, "ə")
    .replace(/[єε]/g, "e")
    .replace(/[\^g]/g, "ɡ")
    .replaceAll("'", "ˈ")
    .replace(/[,.]/g, "ˌ")
    .replaceAll(":", "ː");
  return /^[a-zæɑɒɔəɚɛɜɝɡɪŋʃʊʌʒðθːˈˌ()\- ]+$/.test(sound) ? sound : "";
}

export const isEasy = (row: Pick<WordRow, "tags">) =>
  row.tags.includes("zk") || row.tags.includes("gk");

export function entryOf(row: WordRow): Entry {
  return { text: row.text, meaning: row.meaning, forms: row.forms, easy: isEasy(row) };
}

// Which words a reader who knows the 中考 words, or for harder targets the 高考 ones, may not know.
export function hardWordsIn(rows: WordRow[]) {
  const junior = new Set<string>();
  const senior = new Set<string>();
  for (const row of rows) {
    const rank = row.rank ?? Infinity;
    const known = row.tags.includes("zk") || rank <= 1500;
    if (!known && !row.tags.includes("gk") && rank > 3000) continue;
    for (const form of formsOf(row)) {
      senior.add(form);
      if (known) junior.add(form);
    }
  }
  return async (words: string[], easy: boolean) => {
    const known = easy ? junior : senior;
    return words.filter(
      (word) =>
        !known.has(word) &&
        !word.split(/[-'’]/).every((part) => known.has(part) || part.length < 3),
    );
  };
}
