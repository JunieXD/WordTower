import { markedWords, unmarked } from "../../../shared/question.ts";
import type { Cloze, ContextGuess, Translation } from "../../../shared/schemas.ts";
import { decide, pick, yes } from "../../platform/llm.ts";
import { type Entry, formsOf, markWord, tokens } from "./words.ts";
import type { ContextDraft } from "./write.ts";

// Whether a draft is fit to ask. First what a program can tell, then a model that hasn't seen the
// answer: a question it can't solve has no clear answer, and is thrown away.

// The words of a text, other than the one it is about, that a reader at this level may not know.
export type HardWords = (words: string[], easy: boolean) => Promise<string[]>;

export type Checked<T> = { ok: true; content: T } | { ok: false; why: string };
const no = (why: string) => ({ ok: false, why }) as const;

const CJK = /[一-鿿]/;

// Options must read like entries of a dictionary, alike in form, so that none stands out.
function optionsFault(options: string[]) {
  if (options.some((o) => o.length === 0 || o.length > 10)) return "选项太长";
  if (options.some((o) => !CJK.test(o) || /[A-Za-z，。；：、,.;:…“”"()（）]/.test(o)))
    return "选项写法不对";
  if (options.some((a, i) => options.some((b, j) => i !== j && a.includes(b))))
    return "选项互相包含";
  return null;
}

const countWords = (text: string) => tokens(unmarked(text)).length;

async function vocabularyFault(
  text: string,
  entries: Entry[],
  hardWords: HardWords,
  allowed: number,
) {
  const own = new Set(entries.flatMap((entry) => [...formsOf(entry)]));
  // Names aren't vocabulary: always with a capital, wherever they stand.
  const plain = unmarked(text);
  const lower = new Set(plain.match(/\b[a-z][a-z'’-]*/g));
  const names = new Set((plain.match(/\b[A-Z][a-z]+/g) ?? []).map((word) => word.toLowerCase()));
  const others = [...new Set(tokens(plain))].filter(
    (word) => !own.has(word) && (lower.has(word) || !names.has(word)),
  );
  const hard = await hardWords(
    others,
    entries.every((entry) => entry.easy),
  );
  return hard.length > allowed ? `难词太多：${hard.slice(0, 6).join(" ")}` : null;
}

export async function checkContext(
  draft: ContextDraft,
  entry: Entry,
  hardWords: HardWords,
): Promise<Checked<ContextGuess>> {
  const story = markWord(draft.story.trim(), entry);
  if (!story) return no("故事里没有目标词");
  const length = countWords(story);
  if (length < 30 || length > 80) return no("故事太短或太长");
  const meaning = draft.meaning.trim();
  const distractors = draft.distractors.map((d) => d.trim());
  if (distractors.length !== 3) return no("干扰项不是 3 个");
  const why = draft.why.trim();
  if (!CJK.test(why) || why.length > 90) return no("解析不合要求");
  const fault =
    optionsFault([meaning, ...distractors]) ??
    (await vocabularyFault(story, [entry], hardWords, 3));
  if (fault) return no(fault);

  const judged = await decide(
    {
      短文: story.replaceAll("[[", "【").replaceAll("]]", "】"),
      单词: entry.text,
      词典释义: entry.meaning,
    },
    {
      solve: pick("短文里用【】标出的词，在这里是哪个意思？", {
        c: distractors[1] ?? "",
        a: meaning,
        d: distractors[2] ?? "",
        b: distractors[0] ?? "",
      }),
      sense: yes(`词典释义里有没有“${meaning}”这个意思？意思相近也算有。`),
      story: yes("这篇短文是否通顺，情节前后连贯，没有自相矛盾？"),
    },
  );
  if ((judged.solve.a ?? 0) < 0.65) return no("看着故事选不出正确答案");
  if (judged.sense < 0.4) return no("词典里没有这个意思");
  if (judged.story < 0.4) return no("故事不通顺");
  return { ok: true, content: { story, meaning, distractors, why } };
}

export async function checkTranslation(
  draft: Translation,
  entry: Entry,
): Promise<Checked<Translation>> {
  const zh = draft.zh.trim();
  if (zh.length < 6 || zh.length > 36 || !CJK.test(zh) || /[A-Za-z]/.test(zh))
    return no("中文句子不合要求");
  const en = markWord(draft.en.trim(), entry);
  if (!en) return no("译文里没有目标词");
  if (countWords(en) < 3 || countWords(en) > 30) return no("译文太短或太长");
  const judged = await decide(
    { 中文: zh, 英文: unmarked(en) },
    {
      same: yes("英文是否准确翻译了这句中文，没有多出或漏掉意思？"),
      zh: yes("这句中文是否自然通顺，像平时会说的话？"),
      en: yes("这句英文是否语法正确、地道？"),
    },
  );
  if (judged.same < 0.6) return no("译文和中文对不上");
  if (judged.zh < 0.4) return no("中文不自然");
  if (judged.en < 0.5) return no("英文不地道");
  return { ok: true, content: { zh, en } };
}

export async function checkCloze(
  draft: Cloze,
  entries: Entry[],
  hardWords: HardWords,
): Promise<Checked<Cloze>> {
  const text = draft.text.trim();
  const zh = draft.zh.trim();
  const blanks = markedWords(text).map((word) => word.toLowerCase());
  const wanted = entries.map((entry) => entry.text.toLowerCase());
  if (blanks.length !== wanted.length || [...blanks].sort().join() !== [...wanted].sort().join()) {
    return no("空和目标词对不上");
  }
  const rest = tokens(text.replace(/\[\[.+?\]\]/g, " "));
  if (rest.some((word) => wanted.includes(word))) return no("目标词在空以外又出现了");
  const length = countWords(text);
  if (length < 60 || length > 150) return no("短文太短或太长");
  if (!CJK.test(zh) || /[A-Za-z]{3,}|\[\[/.test(zh)) return no("译文不合要求");
  const fault = await vocabularyFault(text, entries, hardWords, 5);
  if (fault) return no(fault);

  let n = 0;
  const holes = text.replace(/\[\[.+?\]\]/g, () => `____(${++n})`);
  const options = Object.fromEntries([...wanted].sort().map((word) => [word, word]));
  const judged = await decide(
    { 短文: holes },
    Object.fromEntries(
      blanks.map((_, i) => [`b${i}`, pick(`第 (${i + 1}) 个空填哪个词最合适？`, options)] as const),
    ),
  );
  const unsure = blanks.findIndex((word, i) => (judged[`b${i}`]?.[word] ?? 0) < 0.55);
  if (unsure >= 0) return no(`第 ${unsure + 1} 个空答案不唯一`);
  return { ok: true, content: { text, zh } };
}
