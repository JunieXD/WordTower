import { expect, test } from "vitest";
import { formsOf, markWord, phonetic } from "./lexicon.ts";

test.each([
  ["prә'feʃәnl", "prəˈfeʃənl"],
  ["^ɔd", "ɡɒd"],
  ["'p\\\\\\\\:mәntli", "ˈpɜːməntli"],
  [",nʌnðә'les", "ˌnʌnðəˈles"],
  ["'wɒ:tә", "ˈwɔːtə"],
  ["'biznis", "ˈbɪznɪs"],
  ["'infjuәns", "ˈɪnfjuəns"],
  // One sound where it is stressed, two where it isn't.
  ["niә", "nɪə"],
  ["ai'diә", "aɪˈdɪə"],
  ["'mi:diә", "ˈmiːdiə"],
  ["ri'ækt", "riˈækt"],
  ["'ætmәsfiә", "ˈætməsfɪə"],
  ["kjuә", "kjʊə"],
  ["'fjuәl", "ˈfjuːəl"],
])("%s is shown as %s", (raw, shown) => {
  expect(phonetic(raw)).toBe(shown);
});

test.each([
  ["di'rektli, dai'rektli", "dɪˈrektli"],
  ["simәl'teiniәsly; (?@) saim-", "sɪməlˈteɪniəsly"],
  ["jɔ:'selvz,jjә-,jә-", "jɔːˈselvz"],
  ["'bai,pedəl,bai'pe-", "ˈbaɪˌpedəl"],
  ["'sɔ:riŋ 'sɔәr-", "ˈsɔːrɪŋ"],
  ["li:d. led", "liːd"],
])("of several ways of saying a word only the first is shown: %s", (raw, shown) => {
  expect(phonetic(raw)).toBe(shown);
});

test("what can't be made out isn't shown", () => {
  expect(phonetic("-fitʃә")).toBe("");
  expect(phonetic("")).toBe("");
});

const has = (text: string, form: string) => formsOf({ text, forms: [] }).has(form);
test("regular forms, whatever the ending", () => {
  expect(has("carry", "carried")).toBe(true);
  expect(has("stop", "stopping")).toBe(true);
  expect(has("make", "making")).toBe(true);
  expect(has("play", "plaies")).toBe(false);
});

test("a word is found in all its forms", () => {
  const find = { text: "find", forms: ["found"] };
  expect(markWord("She found it. He finds them.", find)).toBe(
    "She [[found]] it. He [[finds]] them.",
  );
  expect(markWord("The dog's tail", { text: "dog", forms: [] })).toBe("The [[dog]]'s tail");
  expect(markWord("Nothing here", find)).toBeNull();
});

test("marks the writer put in the wrong place are put right", () => {
  expect(markWord("[[The old]] map was found", { text: "map", forms: [] })).toBe(
    "The old [[map]] was found",
  );
});
