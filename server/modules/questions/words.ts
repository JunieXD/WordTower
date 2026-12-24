const VOWEL = /[aeiou]/;

// Regular inflections, right or not: they are only looked up, never shown.
function inflections(word: string) {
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

// All a word may look like in a text; `forms` are those of its own that follow no rule.
export function formsOf({ text, forms }: { text: string; forms: string[] }) {
  const word = text.toLowerCase();
  return new Set([word, ...forms.map((form) => form.toLowerCase()), ...inflections(word)]);
}

export function tokens(text: string) {
  return text.toLowerCase().match(/[a-z]+(?:[-'’][a-z]+)*/g) ?? [];
}
