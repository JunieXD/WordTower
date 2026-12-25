import { type ReactNode, useState } from "react";
import { markedWords, QUESTION_NAMES } from "../../shared/question.ts";
import type { Answered } from "../api.ts";
import { Icon } from "../components/icon.tsx";
import { Verdict } from "../components/ui.tsx";
import { sensesOf } from "../components/word.tsx";
import { Detail } from "./detail.tsx";
import { Rate } from "./rate.tsx";

export const kindOf = (item: Answered) =>
  item.given.type === "spelling" ? "单词拼写" : QUESTION_NAMES[item.type];

// The words a question was about, and what there was to know of them.
function briefOf(item: Answered) {
  const [word] = item.words;
  if (item.type === "cloze")
    return { words: markedWords(item.content.text).join(", "), gist: item.content.zh };
  return {
    words: word?.text ?? "",
    gist: item.type === "context" ? item.content.meaning : (sensesOf(word?.meaning ?? "")[0] ?? ""),
  };
}

// All there is to read in a question, to look for something in.
export const textOf = (item: Answered) =>
  [
    ...item.words.flatMap(({ text, meaning }) => [text, meaning]),
    ...Object.values(item.content).flat(),
  ]
    .join("\n")
    .replaceAll(/\[\[|\]\]/g, "")
    .toLowerCase();

// A question they have answered, with their answer, why, and what they think of it.
export function Explained({ item }: { item: Answered }) {
  return (
    <>
      <div className="mb-1 flex min-h-11 items-center justify-between gap-3 text-sm text-soft">
        <span>
          {kindOf(item)}，第 {item.floor} 层，
          <span className={item.correct ? "text-good" : "text-bad"}>
            {item.correct ? "回答正确" : "回答错误"}
          </span>
        </span>
        <span className="-mr-2">
          <Rate questionId={item.id} before={item.rating ?? 0} />
        </span>
      </div>
      <Detail item={item} />
    </>
  );
}

// Questions they have answered, one to a line, and with something of each at its end; pressed, a line
// opens and shows all there was to it.
export const AnswerList = ({
  answers,
  end,
}: {
  answers: Answered[];
  end: (item: Answered) => ReactNode;
}) => (
  <ul className="lined">
    {answers.map((item) => (
      <Row key={`${item.runId}:${item.no}`} item={item} end={end(item)} />
    ))}
  </ul>
);

function Row({ item, end }: { item: Answered; end: ReactNode }) {
  const [open, setOpen] = useState(false);
  const { words, gist } = briefOf(item);
  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="flex min-h-13 w-full items-center gap-3 px-4 py-1.5 text-left hover:bg-well focus-visible:outline-offset-0 sm:px-5"
      >
        <Verdict right={item.correct} />
        <span className="sr-only">{item.correct ? "回答正确：" : "回答错误："}</span>
        <span className="min-w-0 flex-1 truncate">
          <span lang="en" className="mr-3 text-lg">
            {words}
          </span>
          <span className="text-sm text-soft sm:text-base">{gist}</span>
        </span>
        <span className="shrink-0 text-sm text-soft">{end}</span>
        <Icon name="next" className={`text-soft ${open ? "rotate-90" : ""}`} />
      </button>
      {open && (
        <div className="px-4 pb-5 sm:px-5">
          <Explained item={item} />
        </div>
      )}
    </li>
  );
}
