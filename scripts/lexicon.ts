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

// Forms that ECDICT doesn't mention, of words that stand in many a story.
const MORE_FORMS = new Map([
  ["be", "were"],
  ["billion", "billions"],
  ["dozen", "dozens"],
  ["hundred", "hundreds"],
  ["lie", "lied"],
  ["million", "millions"],
  ["thousand", "thousands"],
]);

// The dictionary made from ECDICT by scripts/words.py.
export function readWords(file = "data/words.jsonl") {
  return readFileSync(file, "utf8")
    .trimEnd()
    .split("\n")
    .map((line) => Row.parse(JSON.parse(line)))
    .map((row) => {
      const more = MORE_FORMS.get(row.text);
      return more === undefined ? row : { ...row, forms: [...row.forms, more] };
    });
}

const VOWEL = "aeiouæɑɒɔəɜɪʊʌ";
const ONSET = `(?:^|[ˈˌ])[^${VOWEL}]*`;
// `iə` and `uə` are one sound in a stressed syllable, or in a word that has no other.
const GLIDE = new RegExp(`${ONSET}[iu]ə(?!ʊ)|sfiə$`, "g");

// ECDICT writes sounds with whatever its keyboard had, in several systems, and more than one way of
// saying a word after the other. The first way, in the signs of today's schoolbooks; nothing when
// it can't be made out.
export function phonetic(raw: string) {
  const ways = raw.includes("'")
    ? /;|\(\?|[,.]\s|,(?=')|[,.](?=-|[^,.]*-(?:[,.]|$))/
    : /[;,.]|\(\?/;
  const [first = ""] = raw
    .replace(/\\+:/g, "ə:")
    .split(ways)
    .map((part) => part.replace(/ [^ ]*-$/, "").replaceAll(" ", ""))
    .filter((part) => part !== "");
  const sound = first
    .replace(/[әɚɝ]/g, "ə")
    .replace(/[єεɛ]/g, "e")
    .replace(/[\^g]/g, "ɡ")
    .replace(/'+/g, "ˈ")
    .replace(/[,.]/g, "ˌ")
    .replaceAll(":", "ː")
    .replaceAll("əː", "ɜː")
    .replaceAll("aː", "ɑː")
    .replace(/ɒː|ɔə/g, "ɔː")
    .replace(/[ɒɔ]i/g, "ɔɪ")
    .replace(/ɔ(?![ːɪ])/g, "ɒ")
    .replace(/([ea])i/g, "$1ɪ")
    .replaceAll("au", "aʊ")
    .replace(/[əo]u/g, "əʊ")
    .replace(new RegExp(`(${ONSET})uəl`, "g"), "$1uːəl")
    .replace(GLIDE, (all) => all.replace("iə", "ɪə").replace("uə", "ʊə"))
    // Before another vowel and at the end they stay as they are.
    .replace(new RegExp(`([iu])(?!ː|[ˈˌ]?[${VOWEL}]|[ˈˌ)]*$)`, "g"), (it) =>
      it === "i" ? "ɪ" : "ʊ",
    );
  return /^[abdefhijklmnprstuvwzæɑɒɔəɜɡɪŋʃʊʌʒðθːˈˌ()][a-zæɑɒɔəɜɡɪŋʃʊʌʒðθːˈˌ()-]*$/.test(sound) &&
    !sound.endsWith("-")
    ? sound
    : "";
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
