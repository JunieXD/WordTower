import { z } from "zod";
import { markedWords, unmarked } from "../../../shared/question.ts";
import type { Answer, Given, Question, Translation } from "../../../shared/schemas.ts";
import { AppError } from "../../platform/errors.ts";
import { chat, decide, grade, insist, LlmError, yes } from "../../platform/llm.ts";
import { rateLimit } from "../../platform/rate-limit.ts";
import { formsOf, tokens } from "../questions/words.ts";

export type AskedWord = { id: number; text: string; phonetic: string; forms: string[] };
// A question as it is kept, with the words it is about.
export type Kept = Question & { id: number; words: AskedWord[] };

export type Verdict = {
  correct: boolean;
  given: Given;
  // Word by word, for what is remembered of each.
  words: { wordId: number; correct: boolean }[];
};

const bare = (text: string) => text.replace(/[\s\p{P}]/gu, "");

// What needs no model to see is wrong with a translation.
function plainFault(text: string, zh: string, word: AskedWord) {
  if (/[一-鿿]/.test(text)) {
    return bare(text) === bare(zh)
      ? "这是原来的中文句子，要把它翻译成英文。"
      : "答案里有中文，翻译题要写完整的英文句子。";
  }
  const used = tokens(text);
  if (used.length < 2) return "写一个完整的英文句子。";
  const forms = formsOf(word);
  if (!used.some((token) => forms.has(token) || forms.has(token.replace(/['’]s$/, "")))) {
    return `没有用上目标单词 ${word.text}，或它的变形。`;
  }
  return null;
}

async function markTranslation(text: string, question: Translation, word: AskedWord) {
  const fault = plainFault(text, question.zh, word);
  if (fault !== null) return { correct: false, score: 0, fault };
  const judged = await insist(() =>
    decide(
      { 中文句子: question.zh, 参考译文: unmarked(question.en), 学生的译文: text },
      {
        meaning: grade(
          "学生的译文表达的意思，和中文句子有多接近？换一种说法但意思一样，也算完全一致。",
          ["完全不对", "大部分不对", "差了一截", "基本一致，有小出入", "完全一致"],
        ),
        grammar: grade("学生的译文语法和拼写怎么样？", [
          "读不懂",
          "错误很多",
          "有明显错误，但能懂",
          "有小错",
          "没有错误",
        ]),
        word: yes(`学生的译文里，${word.text} 这个词的意思和用法对不对？`),
      },
    ),
  ).catch((error: unknown) => {
    if (!(error instanceof LlmError)) throw error;
    throw new AppError(503, "judge_away", "批改暂时没有响应，答案还在，过几秒再提交一次", {
      cause: error,
    });
  });
  const score = Math.round(
    100 * (0.5 * judged.meaning + 0.35 * judged.grammar + 0.15 * judged.word),
  );
  const correct = judged.meaning >= 0.6 && judged.grammar >= 0.5 && judged.word >= 0.5;
  // The score says the same as the verdict: 60 and up is right.
  return { correct, score: correct ? Math.max(60, score) : Math.min(59, score) };
}

export async function judge(userId: number, question: Kept, answer: Answer): Promise<Verdict> {
  const [word] = question.words;
  if (!word) throw new Error(`Question ${question.id} is about no word`);

  if (question.type === "context" && answer.type === "context") {
    const correct = answer.choice === question.content.meaning;
    return { correct, given: answer, words: [{ wordId: word.id, correct }] };
  }

  if (question.type === "cloze" && answer.type === "cloze") {
    const words = markedWords(question.content.text).map((text, i) => ({
      wordId:
        question.words.find((w) => w.text.toLowerCase() === text.toLowerCase())?.id ?? word.id,
      correct: answer.words[i] === text,
    }));
    return { correct: words.every((w) => w.correct), given: answer, words };
  }

  if (question.type === "translation" && answer.type === "translation") {
    rateLimit(`translation:${userId}`, 20, 60_000);
    const { correct, ...marks } = await markTranslation(answer.text, question.content, word);
    return { correct, given: { ...answer, ...marks }, words: [{ wordId: word.id, correct }] };
  }

  throw new AppError(400, "invalid_request", "答案和题目的类型对不上");
}

const COMMENTER = `你是耐心的英语老师，批改学生把中文翻译成英文的句子。对错和分数已经定了，你来写点评。只输出 JSON：{"comment":"","better":""}
- comment：直接对学生说话，称呼“你”。先说哪里好，再说具体的问题：哪个词、哪处语法、怎么改。没有问题就说好在哪。中文，60 个字以内，不要提分数，不要和给出的对错矛盾。
- better：在学生原句的基础上改好的英文句子，尽量保留他的说法，要用到目标单词。原句已经很好就原样返回。`;

// What there is to say about a translation. Takes a few seconds, so it comes after the verdict.
export async function commentOn(
  question: Translation,
  word: string,
  given: Extract<Given, { type: "translation" }>,
  correct: boolean,
) {
  const { value } = await insist(() =>
    chat({
      system: COMMENTER,
      user: `中文句子：${question.zh}\n目标单词：${word}\n参考译文：${unmarked(question.en)}\n学生的译文：<<<${given.text}>>>\n结果：${correct ? "对" : "错"}${given.fault ? `，因为${given.fault}` : ""}`,
      schema: z.object({ comment: z.string(), better: z.string() }),
      maxTokens: 300,
      temperature: 0.3,
      timeoutMs: 20_000,
    }),
  );
  return value;
}
