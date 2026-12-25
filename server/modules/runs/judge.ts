import { markedWords, unmarked, wordAt } from "../../../shared/question.ts";
import type { Answer } from "../../../shared/schemas.ts";
import { AppError } from "../../platform/errors.ts";
import type { Recall } from "../memory/service.ts";
import { tokens } from "../questions/words.ts";
import type { Kept } from "./question.ts";

type Verdict = {
  correct: boolean;
  // Word by word, for what is remembered of each.
  recalls: Recall[];
};

// How the question was asked: a translation as a word to spell, or anything with a hint.
type Asking = { spelling: boolean; hinted: boolean };

// Too fast to have read the story: they knew the word. Two hundred words a minute is an easy pace,
// and this is less than half the time that takes.
const MS_A_WORD = 135;
const knownBefore = (story: string, ms: number | undefined) =>
  ms !== undefined && ms < tokens(story).length * MS_A_WORD;

const bare = (text: string) => text.toLowerCase().replace(/[\s\p{P}]/gu, "");

// How many letters one word is from another: put in, left out or changed.
function lettersOff(a: string, b: string) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (const [i, letter] of a.split("").entries()) {
    const next = [i + 1];
    for (let j = 1; j <= b.length; j++) {
      const same = letter === b.charAt(j - 1) ? 0 : 1;
      next.push(Math.min((row[j] ?? 0) + 1, (next[j - 1] ?? 0) + 1, (row[j - 1] ?? 0) + same));
    }
    row = next;
  }
  return row[b.length] ?? 0;
}

export function judge(
  question: Kept,
  asking: Asking,
  answer: Answer,
  ms: number | undefined,
): Verdict {
  const verdict = judged(question, asking.spelling, answer, ms);
  if (!asking.hinted) return verdict;
  // What someone knows with help isn't known. In a cloze the hint is about one of the four.
  const recalls = verdict.recalls.map((recall, i): Recall =>
    recall.how === "wrong" || (question.type === "cloze" && i > 0)
      ? recall
      : { ...recall, how: "partly" },
  );
  return { ...verdict, recalls };
}

function judged(
  question: Kept,
  spelling: boolean,
  answer: Answer,
  ms: number | undefined,
): Verdict {
  const [word] = question.words;
  if (!word) throw new Error(`Question ${question.id} is about no word`);

  if (question.type === "context" && answer.type === "context") {
    const correct = answer.choice === question.content.meaning;
    const known = correct && knownBefore(question.content.story, ms);
    const how = known ? "known" : correct ? "right" : "wrong";
    return { correct, recalls: [{ wordId: word.id, how }] };
  }

  if (question.type === "cloze" && answer.type === "cloze") {
    const recalls = markedWords(question.content.text).map((text, i): Recall => ({
      wordId: wordAt(question.words, text)?.id ?? word.id,
      how: answer.words[i] === text ? "right" : "wrong",
    }));
    return { correct: recalls.every(({ how }) => how === "right"), recalls };
  }

  if (question.type === "translation" && spelling && answer.type === "spelling") {
    const right = (markedWords(question.content.en)[0] ?? "").toLowerCase();
    const off = lettersOff(answer.text.toLowerCase(), right);
    // Nearly right is no answer, but it isn't forgotten either.
    const how = off === 0 ? "known" : off <= right.length / 4 ? "partly" : "wrong";
    return { correct: off === 0, recalls: [{ wordId: word.id, how }] };
  }

  if (question.type === "translation" && !spelling && answer.type === "translation") {
    const { en } = question.content;
    const correct = bare(answer.text) === bare(unmarked(en));
    // The right word in a sentence that is wrong isn't forgotten.
    const used = en
      .split(" ")
      .some((token) => token.includes("[[") && answer.text.split(" ").includes(unmarked(token)));
    const how = correct ? "known" : used ? "partly" : "wrong";
    return { correct, recalls: [{ wordId: word.id, how }] };
  }

  throw new AppError(400, "invalid_request", "答案与题目类型不符");
}
