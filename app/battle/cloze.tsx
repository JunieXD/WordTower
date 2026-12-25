import { useEffect, useRef, useState } from "react";
import { markedWords, pieces } from "../../shared/question.ts";
import { Reading, Words } from "../components/reading.tsx";
import { Button, Panel } from "../components/ui.tsx";
import { still } from "../world/actor.ts";
import { Foot, KeyHint, Options, type Props, Stage } from "./stage.tsx";

// Four words to put back into a text.
export function Cloze({ question, busy, result, hint, sheet, onAnswer }: Props<"cloze">) {
  const [chosen, setFilled] = useState<(string | null)[]>([null, null, null, null]);
  // The first by the hint, wherever they had put that word.
  const first = hint?.type === "cloze" ? hint.first : null;
  const filled =
    first === null
      ? chosen
      : [first, ...chosen.slice(1).map((word) => (word === first ? null : word))];
  const words = result?.given.type === "cloze" ? result.given.words : filled;
  const answers = result?.solution.type === "cloze" ? markedWords(result.solution.text) : null;
  const locked = busy || result !== null;
  const next = filled.indexOf(null);
  const last = filled.findLastIndex((word) => word !== null);
  const put = (blank: number, word: string | null) =>
    setFilled(filled.map((old, i) => (i === blank ? word : old)));

  // On a phone the blank that is next may be further down, under the words to choose from. With all
  // of them filled the word pressed last can't be pressed any more, and the keyboard goes on.
  const nextBlank = useRef<HTMLButtonElement>(null);
  const submit = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (next < 0) submit.current?.focus({ preventScroll: true });
    if (next > 0)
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
      sheet={sheet}
      foot={
        <Foot>
          <Options
            prompt={
              <span className="flex items-center justify-between gap-3">
                依次点击单词，填入空格。
                <Button
                  ref={submit}
                  busy={busy}
                  disabled={next >= 0}
                  onClick={() =>
                    onAnswer({ type: "cloze", words: filled.map((word) => word ?? "") })
                  }
                >
                  提交
                </Button>
              </span>
            }
          >
            {question.options.map((option, i) => (
              <button
                key={option}
                type="button"
                lang="en"
                data-key={i + 1}
                disabled={locked || filled.includes(option)}
                onClick={() => put(next, option)}
                className="key flex min-h-13 items-center gap-3 px-4 py-2 text-left text-lg leading-tight disabled:opacity-35"
              >
                <KeyHint>{i + 1}</KeyHint>
                {option}
              </button>
            ))}
          </Options>
        </Foot>
      }
    >
      <Panel className="mb-4">
        <Reading className="text-lg leading-[2.1]" secret={result === null ? question.options : []}>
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
                disabled={locked || word === null || (blank === 0 && first !== null)}
                {...(blank === last && { "data-key": "Backspace" })}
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
      </Panel>
    </Stage>
  );
}
