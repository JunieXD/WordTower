import { useEffect, useRef, useState } from "react";
import { markedWords, pieces } from "../../shared/question.ts";
import { Reading, Words } from "../components/reading.tsx";
import { still } from "../world/actor.ts";
import {
  Finish,
  KeyHint,
  optionClass,
  Options,
  Paper,
  Prompt,
  type Props,
  Stage,
} from "./stage.tsx";

// Four words to put back into a text.
export function Cloze({ question, busy, result, hint, pace, sheet, onAnswer }: Props<"cloze">) {
  const [chosen, setFilled] = useState<(string | null)[]>([null, null, null, null]);
  // The blank they have pressed, to fill it before the others.
  const [picked, setPicked] = useState<number | null>(null);
  // The first by the hint, wherever they had put that word.
  const first = hint?.type === "cloze" ? hint.first : null;
  const filled =
    first === null
      ? chosen
      : [first, ...chosen.slice(1).map((word) => (word === first ? null : word))];
  const words = result?.given.type === "cloze" ? result.given.words : filled;
  const solution = result?.solution.type === "cloze" ? result.solution : null;
  const answers = solution && markedWords(solution.text);
  const locked = busy || result !== null;
  const next = picked !== null && filled[picked] === null ? picked : filled.indexOf(null);
  const last = filled.findLastIndex((word, i) => word !== null && !(i === 0 && first !== null));
  function put(blank: number, word: string | null) {
    setFilled(filled.map((old, i) => (i === blank ? word : old)));
    setPicked(word === null ? blank : null);
  }

  // The blank that is next may be further down in the text than what is in sight. With all of them
  // filled the word pressed last can't be pressed any more, and the keyboard goes on.
  const nextBlank = useRef<HTMLButtonElement>(null);
  const submit = useRef<HTMLButtonElement>(null);
  const before = useRef(next);
  useEffect(() => {
    if (before.current === next) return;
    before.current = next;
    if (next < 0) submit.current?.focus({ preventScroll: true });
    else
      nextBlank.current?.scrollIntoView({
        block: "nearest",
        behavior: still() ? "auto" : "smooth",
      });
  }, [next]);

  function lookOf(blank: number) {
    if (answers) return answers[blank] === words[blank] ? "key key-right" : "key key-wrong";
    if (words[blank] !== null) return "key key-main";
    return blank === next && !locked ? "slot text-link [--stone:var(--link)]" : "slot text-soft";
  }

  return (
    <Stage
      pace={pace}
      sheet={sheet}
      keys={
        <>
          <Prompt className="low:hidden">点击单词，填入空格：</Prompt>
          <Options>
            {question.options.map((option, i) => (
              <button
                key={option}
                type="button"
                lang="en"
                data-key={i + 1}
                disabled={locked || filled.includes(option)}
                onClick={() => put(next, option)}
                className={`${optionClass} disabled:opacity-35`}
              >
                <KeyHint>{i + 1}</KeyHint>
                {option}
              </button>
            ))}
          </Options>
        </>
      }
      finish={
        <Finish
          ref={submit}
          busy={busy}
          empty={last < 0}
          ready={!filled.includes(null)}
          onUndo={() => put(last, null)}
          onSend={() => onAnswer({ type: "cloze", words: filled.map((word) => word ?? "") })}
        />
      }
    >
      <Paper>
        <Reading
          leading="leading-[1.95] sm:leading-[2.1]"
          secret={result === null ? question.options : []}
        >
          {pieces(question.text).map((piece, i) => {
            if (!piece.marked) return <Words key={i}>{piece.text}</Words>;
            const blank = Number(piece.text) - 1;
            const word = words[blank] ?? null;
            const wrong = answers && answers[blank] !== word;
            return (
              <button
                key={i}
                ref={blank === next ? nextBlank : null}
                type="button"
                disabled={locked || (blank === 0 && first !== null)}
                aria-label={`第 ${blank + 1} 个空格${word === null ? "" : `：${word}，点击可取消`}`}
                onClick={() => put(blank, null)}
                className={`mx-1.5 inline-block min-w-[4em] scroll-my-20 px-[0.4em] text-center leading-[1.45] ${lookOf(blank)}`}
              >
                {word === null ? blank + 1 : wrong ? <s>{word}</s> : word}
                {wrong && ` ${answers[blank] ?? ""}`}
              </button>
            );
          })}
        </Reading>
        {solution && (
          <p className="mt-4 border-t-(length:--u) border-line pt-3 text-soft">{solution.zh}</p>
        )}
      </Paper>
    </Stage>
  );
}
