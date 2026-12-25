import { useEffect, useRef, useState } from "react";
import { markedWords, pieces } from "../../shared/question.ts";
import { Reading, Words } from "../components/reading.tsx";
import { Finish, Paper, Prompt, type Props, Stage } from "./stage.tsx";

// The word that is missing from a sentence, from the letters it is made of. Each is there once,
// however often it takes it, so what is left over doesn't tell where it goes.
export function Spelling({
  question,
  busy,
  result,
  hint,
  pace,
  sheet,
  onAnswer,
}: Props<"spelling">) {
  const { zh, text, letters, length } = question;
  const given = hint?.type === "spelling" ? hint.start.toLowerCase() : "";
  const [typed, setTyped] = useState("");
  const word = typed.startsWith(given) ? typed : given;
  const whole = word.length === length;
  const locked = busy || result !== null;
  const right =
    result?.solution.type === "translation" ? (markedWords(result.solution.en)[0] ?? "") : null;
  const mine = result?.given.type === "spelling" ? result.given.text : word;
  // At the start of the sentence.
  const shown = text.startsWith("[[") ? mine.charAt(0).toUpperCase() + mine.slice(1) : mine;

  // The letter pressed last can't be pressed any more, and the keyboard goes on.
  const submit = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (whole) submit.current?.focus({ preventScroll: true });
  }, [whole]);

  function lookOf(i: number) {
    if (right !== null)
      return shown.charAt(i).toLowerCase() === right.charAt(i).toLowerCase()
        ? "border-good text-good"
        : "border-bad text-bad";
    if (i < given.length) return "border-line text-soft";
    return i === word.length ? "border-link bg-line/60" : "border-stone text-link";
  }

  // In one row, or two of about the same length.
  const columns = letters.length > 6 ? Math.ceil(letters.length / 2) : letters.length;
  return (
    <Stage
      pace={pace}
      sheet={sheet}
      keys={
        <>
          <Prompt>点击字母拼写单词，字母可以重复使用：</Prompt>
          <div
            lang="en"
            className="mx-auto grid gap-2 sm:mx-0"
            style={{
              gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))`,
              maxWidth: `${columns * 6}rem`,
            }}
          >
            {letters.map((letter) => (
              <button
                key={letter}
                type="button"
                data-key={letter}
                disabled={locked || whole}
                onClick={() => setTyped(word + letter)}
                className="key min-h-13 text-xl leading-none"
              >
                {letter}
              </button>
            ))}
          </div>
        </>
      }
      finish={
        <Finish
          ref={submit}
          busy={busy}
          empty={word.length === given.length}
          ready={whole}
          onUndo={() => setTyped(word.slice(0, -1))}
          onSend={() => onAnswer({ type: "spelling", text: word })}
        />
      }
    >
      <Paper>
        <p className="mb-2 text-lg leading-normal sm:mb-3">{zh}</p>
        <Reading secret={[]}>
          {pieces(text).map((piece, i) =>
            piece.marked ? (
              <span key={i}>
                <output
                  aria-label={`共 ${length} 个字母${shown === "" ? "" : `，已填写 ${shown}`}`}
                  className="whitespace-nowrap"
                >
                  {Array.from({ length }, (_, at) => (
                    <span
                      key={at}
                      aria-hidden
                      className={`mx-px inline-block h-[1.4em] w-[0.85em] border-b-(length:--u) text-center align-bottom leading-[1.4] ${lookOf(at)}`}
                    >
                      {shown.charAt(at)}
                    </span>
                  ))}
                </output>
                {result && !result.correct && <span className="text-good"> {right}</span>}
              </span>
            ) : (
              <Words key={i}>{piece.text}</Words>
            ),
          )}
        </Reading>
      </Paper>
    </Stage>
  );
}
