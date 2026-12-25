import { useEffect, useRef, useState } from "react";
import { markedWords, pieces } from "../../shared/question.ts";
import { Reading, Words } from "../components/reading.tsx";
import { Button, Panel } from "../components/ui.tsx";
import { Foot, type Props, Stage } from "./stage.tsx";

// The word that is missing from a sentence, letter by letter. The first is given, and with a hint
// some more. The letters stay in sight at the bottom, above the keyboard of a phone.
export function Spelling({ question, busy, result, hint, sheet, onAnswer }: Props<"spelling">) {
  const { zh, text, first, length } = question;
  const given = hint?.type === "spelling" ? hint.letters : first;
  const [typed, setTyped] = useState(first);
  const word = typed.length < given.length ? given : typed;
  const whole = word.length === length;
  const field = useRef<HTMLInputElement>(null);
  const locked = busy || result !== null;
  const mine = result?.given.type === "spelling" ? result.given.text : word;
  const right =
    result?.solution.type === "translation" ? (markedWords(result.solution.en)[0] ?? "") : null;

  // On a phone the keyboard would cover the sentence before it is read.
  useEffect(() => {
    if (matchMedia("(pointer: fine)").matches) field.current?.focus({ preventScroll: true });
  }, []);

  const submit = () => {
    if (whole && !locked) onAnswer({ type: "spelling", text: word });
  };
  function lookOf(i: number) {
    if (right === null) return i < given.length ? "text-soft" : i === word.length ? "bg-lit" : "";
    return mine.charAt(i).toLowerCase() === right.charAt(i).toLowerCase()
      ? "text-good"
      : "text-bad";
  }

  return (
    <Stage
      sheet={sheet}
      foot={
        <Foot>
          <p className="mb-2.5 squeezed:hidden short:hidden">根据句意，拼写空缺的单词：</p>
          <div className="grid items-center gap-4 sm:grid-cols-[1fr_auto]">
            <label className="relative flex gap-[calc(3*var(--u))] px-(--u)" lang="en">
              {Array.from({ length }, (_, i) => (
                <span
                  key={i}
                  aria-hidden
                  className={`slot grid h-12 max-w-11 min-w-0 flex-1 place-items-center text-xl leading-none ${lookOf(i)}`}
                >
                  {mine.charAt(i)}
                </span>
              ))}
              <input
                ref={field}
                value={mine}
                readOnly={locked}
                maxLength={length}
                aria-label={`拼写单词，共 ${length} 个字母，首字母为 ${first}`}
                autoCapitalize="none"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                enterKeyHint="send"
                onChange={(event) => {
                  const letters = event.target.value.replace(/[^A-Za-z]/g, "");
                  setTyped(letters.startsWith(given) ? letters : given);
                }}
                onFocus={(event) => event.target.setSelectionRange(length, length)}
                onKeyDown={(event) => {
                  if (event.key !== "Enter" || event.nativeEvent.isComposing || locked) return;
                  event.preventDefault();
                  submit();
                  if (whole) event.currentTarget.blur();
                }}
                className="absolute inset-0 size-full opacity-0"
              />
            </label>
            <Button
              size="lg"
              className="w-full sm:w-auto"
              busy={busy}
              disabled={!whole}
              onClick={submit}
            >
              提交
            </Button>
          </div>
        </Foot>
      }
    >
      <Panel className="mb-4">
        <p className="mb-3 text-lg">{zh}</p>
        <Reading className="text-lg" secret={[]}>
          {pieces(text).map((piece, i) =>
            piece.marked ? (
              <span key={i} className="text-gold">
                {first}
                {"_".repeat(length - 1)}
              </span>
            ) : (
              <Words key={i}>{piece.text}</Words>
            ),
          )}
        </Reading>
      </Panel>
    </Stage>
  );
}
