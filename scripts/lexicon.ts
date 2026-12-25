import { readFileSync } from "node:fs";
import { z } from "zod";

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

// Too plain for a story of their own: whoever can read one knows them.
const PLAIN = new Set(
  `a an the and or but if so as at by for from in into of on to with than I me my you your yours he
  him his she her hers it its we us our ours they them their myself yourself himself herself itself
  ourselves themselves oneself this that these those here there who what when where be do have can
  could would should shall not no yes oh ah ha hi hey hello bye goodbye goodby mm OK one two three
  four five six seven eight nine ten some any many all other now then out up something anything
  everything someone everybody anyone after before because`.split(/\s+/),
);
export const worthAsking = ({ text }: Pick<WordRow, "text">) => !PLAIN.has(text);

// A word as the writer and the checks need it.
export type Entry = Pick<WordRow, "text" | "meaning" | "forms"> & {
  // Whether it is one of the easy words (中考、高考), whose questions use only the easiest others.
  easy: boolean;
};

export function entryOf(row: WordRow): Entry {
  return { text: row.text, meaning: row.meaning, forms: row.forms, easy: isEasy(row) };
}

// Regular inflections, right or not: they are only looked up, never shown.
function inflections(word: string) {
  const forms = ["s", "es", "ed", "ing", "er", "est", "'s"].map((ending) => word + ending);
  if (word.endsWith("e")) {
    const stem = word.slice(0, -1);
    forms.push(`${stem}ed`, `${stem}ing`, `${stem}er`, `${stem}est`);
  }
  if (word.endsWith("y") && !/[aeiou]/.test(word.at(-2) ?? "")) {
    const stem = word.slice(0, -1);
    forms.push(`${stem}ies`, `${stem}ied`, `${stem}ier`, `${stem}iest`);
  }
  if (/[aeiou][^aeiouwxy]$/.test(word)) {
    const doubled = word + word.at(-1);
    forms.push(`${doubled}ed`, `${doubled}ing`, `${doubled}er`, `${doubled}est`);
  }
  return forms;
}

// All a word may look like in a text; `forms` are those of its own that follow no rule.
export function formsOf({ text, forms }: { text: string; forms: string[] }) {
  const word = text.toLowerCase();
  return new Set([word, ...forms.map((form) => form.toLowerCase()), ...inflections(word)]);
}

// Marks every place the word stands in the text, in any form; null when it isn't there.
export function markWord(text: string, entry: Pick<Entry, "text" | "forms">) {
  const forms = formsOf(entry);
  const marked = text
    .replace(/\[\[|\]\]/g, "")
    .replace(/[A-Za-z]+(?:[-'’][A-Za-z]+)*/g, (token) => {
      const bare = token.replace(/['’]s$/, "");
      if (!forms.has(token.toLowerCase()) && !forms.has(bare.toLowerCase())) return token;
      return bare === token ? `[[${token}]]` : `[[${bare}]]${token.slice(bare.length)}`;
    });
  return marked.includes("[[") ? marked : null;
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
