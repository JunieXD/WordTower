// A word as the writer and the checks need it.
export type Entry = {
  text: string;
  meaning: string;
  // Its inflections that don't follow the rules, and those that do.
  forms: string[];
  // Whether it is one of the easy words (中考、高考), whose questions use only the easiest others.
  easy: boolean;
};

const VOWEL = /[aeiou]/;

// Regular inflections, right or not: they are only looked up, never shown.
export function inflections(word: string) {
  const forms = ["s", "es", "ed", "ing", "er", "est", "'s"].map((ending) => word + ending);
  if (word.endsWith("e")) {
    const stem = word.slice(0, -1);
    forms.push(`${stem}ed`, `${stem}ing`, `${stem}er`, `${stem}est`);
  }
  if (word.endsWith("y") && !VOWEL.test(word.at(-2) ?? "")) {
    const stem = word.slice(0, -1);
    forms.push(`${stem}ies`, `${stem}ied`, `${stem}ier`, `${stem}iest`);
  }
  if (/[aeiou][^aeiouwxy]$/.test(word)) {
    const doubled = word + word.at(-1);
    forms.push(`${doubled}ed`, `${doubled}ing`, `${doubled}er`, `${doubled}est`);
  }
  return forms;
}

export function formsOf(entry: Pick<Entry, "text" | "forms">) {
  const word = entry.text.toLowerCase();
  return new Set([word, ...entry.forms.map((form) => form.toLowerCase()), ...inflections(word)]);
}

export function tokens(text: string) {
  return text.toLowerCase().match(/[a-z]+(?:[-'’][a-z]+)*/g) ?? [];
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

// Whether to ask about a word at all: not about the likes of "the", "whom" and "wow".
export function worthAsking(meaning: string, rank: number | null) {
  const kinds = meaning.split("\n").map((line) => /^([a-z]+)\./.exec(line)?.[1] ?? "");
  const little = kinds.every((kind) =>
    ["art", "pron", "prep", "conj", "aux", "int"].includes(kind),
  );
  return !(little && (rank ?? Infinity) < 4000);
}
