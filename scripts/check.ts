import { z } from "zod";
import { formsOf, tokens } from "../server/modules/questions/words.ts";
import { markedWords, unmarked } from "../shared/question.ts";
import type { Cloze, ContextGuess, Translation } from "../shared/schemas.ts";
import { type Entry, markWord } from "./lexicon.ts";
import { ask } from "./model.ts";
import type { ContextDraft } from "./write.ts";

// Whether a draft is fit to ask. First what a program can tell, then the model, which isn't told
// the answer: a question it can't solve has no clear answer, and is thrown away.

// The words of a text, other than the one it is about, that a reader at this level may not know.
type HardWords = (words: string[], easy: boolean) => Promise<string[]>;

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

  // In an order that tells nothing.
  const options = [meaning, ...distractors].sort();
  const letters = ["A", "B", "C", "D"];
  const value = await ask({
    system: `你在做一道英语阅读题，顺便看看题目有没有毛病。只输出 JSON：{"answer":"A","also":["C"],"sense":true,"story":true}
- answer：短文里用【】标出的词在这里是哪个意思，选一个字母。
- also：其余三个选项里，和你选的意思相近，或者放进短文同样说得通的，写出它们的字母；一个都没有就写 []。
- sense：你选的意思是不是标出的词在这里的准确译法，词性也对，而且是平常的说法。过时的、拗口的、词典里凑数的译法（honest 译成坦直的，survival 译成残存）都算 false。
- story：短文是否通顺，情节前后连贯，没有自相矛盾，没有语法错误。`,
    user: `短文：${story.replaceAll("[[", "【").replaceAll("]]", "】")}\n单词：${entry.text}\n词典释义：${entry.meaning}\n${options.map((option, i) => `${letters[i] ?? ""}. ${option}`).join("\n")}`,
    schema: z.object({
      answer: z.string(),
      also: z.array(z.string()),
      sense: z.boolean(),
      story: z.boolean(),
    }),
    maxTokens: 60,
  });
  const optionAt = (letter: string) => options[letters.indexOf(letter.trim().charAt(0))];
  if (optionAt(value.answer) !== meaning) return no("看着故事选不出正确答案");
  if (value.also.some((letter) => distractors.includes(optionAt(letter) ?? ""))) {
    return no("别的选项也说得通");
  }
  if (!value.sense) return no("答案的译法不好");
  if (!value.story) return no("故事不通顺");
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
  const value = await ask({
    system: `检查一句中文和它的英文译文。只输出 JSON：{"same":true,"zh":true,"en":true}
- same：英文准确翻译了这句中文，没有多出或漏掉意思。
- zh：这句中文自然通顺，像平时会说的话。
- en：这句英文语法正确、地道。`,
    user: `中文：${zh}\n英文：${unmarked(en)}`,
    schema: z.object({ same: z.boolean(), zh: z.boolean(), en: z.boolean() }),
    maxTokens: 40,
  });
  if (!value.same) return no("译文和中文对不上");
  if (!value.zh) return no("中文不自然");
  if (!value.en) return no("英文不地道");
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
  const value = await ask({
    system: `做一道完形填空：从给出的 4 个词里给每个空选一个，每个词用一次。只输出 JSON：{"answers":["第 1 个空的词","第 2 个","第 3 个","第 4 个"]}`,
    user: `短文：${holes}\n可选：${[...wanted].sort().join("、")}`,
    schema: z.object({ answers: z.array(z.string()).length(4) }),
    maxTokens: 80,
  });
  const wrong = blanks.findIndex((word, i) => value.answers[i]?.trim().toLowerCase() !== word);
  if (wrong >= 0) return no(`第 ${wrong + 1} 个空答案不唯一`);
  return { ok: true, content: { text, zh } };
}
