import { expect, test } from "vitest";
import { phonetic } from "./lexicon.ts";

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
