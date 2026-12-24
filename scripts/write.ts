import { z } from "zod";
import type { Entry } from "./lexicon.ts";
import { ask } from "./model.ts";

// What the model is asked to write. What comes back is only a draft: check.ts decides what is kept.

const RULES = `story 的要求：
- 40 到 60 个英文单词，一个有情节、前后连贯的小故事，读者能从上下文感觉到目标词的意思，但不要直接解释它。
- story 里必须写出目标词本身（可以变形），用 [[ ]] 标出来；只标目标词。
- 其余单词要简单，不超过给出的词汇范围；语法要对，a 和 an 别用错。
- 每个故事的人物、地点、事情都要不同，人名多样，不要总是 Tom、Lucy、Lily。
meaning 的要求：
- 目标词在这个故事里的中文意思，写成词典义项，1 到 8 个字，不带词性和标点。
- 用学生该记的常用说法。给出的词典释义供参考，里面有些译法过时、拗口，不要照抄：honest 写“诚实的”，不写“坦直的”；survival 写“生存”，不写“残存”。
distractors 的要求：
- 3 个干扰项，词性、长短、写法都和 meaning 一样，单看像是这个词可能的意思，放进故事里就说不通。
- 这个词有别的常见义项时优先用它们。
- 不能和 meaning 意思相近，互相也不能相近，不能只差量词、单位或程度。
- 写完把每个干扰项放进故事读一遍，还说得通的就换掉。
why 的要求：
- 一两句中文解析，指出故事里的哪个线索说明是这个意思，不超过 45 个字，直接对读者说话。引用词句时用「」，不能出现双引号。`;

const WRITER = `你为背单词的网站出题，读者是中国学生。只输出 JSON。`;

const Pair = z.object({
  items: z.array(
    z.object({
      word: z.string(),
      story: z.string(),
      meaning: z.string(),
      distractors: z.array(z.string()),
      why: z.string(),
      zh: z.string(),
      en: z.string(),
    }),
  ),
});

const PAIR = `${WRITER}对每个目标词写一道语境猜词题和一道翻译题。

一、语境猜词
${RULES}

二、翻译
- zh：一句自然的中文，10 到 24 个字，说一件具体的事，翻译成英文时自然会用到目标词。不夹英文，不提目标词。
- en：它的参考译文，地道简单，目标词用 [[ ]] 标出来。

例子：
{"items":[{"word":"discover","story":"While cleaning the old library, Emma moved a heavy bookshelf. Behind it, she [[discovered]] a small wooden door. Nobody in the school had ever talked about it. She pushed it open and found a quiet garden full of flowers. She ran to tell her friends.","meaning":"发现","distractors":["修理","借用","锁上"],"why":"没人提过这扇门，她移开书架才看到，所以是“发现”。","zh":"他们在地下室发现了一封旧信。","en":"They [[discovered]] an old letter in the basement."}]}`;

function describe(entry: Entry, extra = "") {
  const range = entry.easy ? "初中词汇" : "高中词汇";
  return `${entry.text}（其余单词用${range}）${extra}\n词典释义：${entry.meaning.replaceAll("\n", "；")}`;
}

export async function writePairs(entries: Entry[]) {
  const { items } = await ask({
    system: PAIR,
    user: `目标词：\n${entries.map((entry, i) => `${i + 1}. ${describe(entry)}`).join("\n")}\n\n按顺序输出 {"items":[…]}，每个词一项，共 ${entries.length} 项。`,
    schema: Pair,
    maxTokens: 450 * entries.length,
    temperature: 0.8,
    timeoutMs: 120_000,
  });
  return items;
}

const Context = Pair.shape.items.element.pick({
  word: true,
  story: true,
  meaning: true,
  distractors: true,
  why: true,
});
export type ContextDraft = z.infer<typeof Context>;

const CONTEXT = `${WRITER}对每个目标词再写一道语境猜词题。

${RULES}
- 每个词会附上已经出过的意思。它还有别的常见意思时，这次考别的意思，生僻、过时、行业里才用的不算；没有的话意思照旧，但故事的场景要完全不同。

输出 {"items":[{"word":"","story":"","meaning":"","distractors":["","",""],"why":""}]}`;

export async function writeContexts(entries: (Entry & { used: string[] })[]) {
  const { items } = await ask({
    system: CONTEXT,
    user: `目标词：\n${entries.map((entry, i) => `${i + 1}. ${describe(entry, `，已经出过的意思：${entry.used.join("、")}`)}`).join("\n")}\n\n按顺序输出，每个词一项，共 ${entries.length} 项。`,
    schema: z.object({ items: z.array(Context) }),
    maxTokens: 330 * entries.length,
    temperature: 0.9,
    timeoutMs: 120_000,
  });
  return items;
}

const CLOZE = `${WRITER}用给出的 4 个目标词写一篇完形填空。
- text：80 到 110 个英文单词的短文，有情节，前后连贯。4 个目标词每个正好用一次，保持原形不变，用 [[ ]] 标出来，标记里只有这个词。
- 每个空的上下文都要有足够的线索：把 4 个词都挖掉再给读者选，每个空只有一个词说得通。
- 其余单词要简单，不超过给出的词汇范围。
- zh：全文的中文翻译，自然完整，人名也译成中文，不夹英文，不带标记。
输出 {"text":"","zh":""}`;

export function writeCloze(entries: Entry[]) {
  return ask({
    system: CLOZE,
    user: `其余单词用${entries.every((entry) => entry.easy) ? "初中词汇" : "高中词汇"}。目标词：\n${entries.map((entry) => `- ${entry.text}：${entry.meaning.replaceAll("\n", "；")}`).join("\n")}`,
    schema: z.object({ text: z.string(), zh: z.string() }),
    maxTokens: 900,
    temperature: 0.8,
    timeoutMs: 120_000,
  });
}
