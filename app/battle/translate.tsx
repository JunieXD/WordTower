import { useEffect, useRef, useState } from "react";
import { Compared } from "./detail.tsx";
import { Finish, KeyHint, Paper, type Props, Stage } from "./stage.tsx";

const chunkClass =
  "key flex min-h-10 items-center gap-2 px-2.5 py-1 text-left leading-tight sm:min-h-11 sm:px-3 sm:text-lg";

// A sentence to say in English, from the pieces it is made of and some that don't belong.
export function Translate({
  question,
  busy,
  result,
  hint,
  pace,
  sheet,
  onAnswer,
}: Props<"translation">) {
  const { zh, chunks } = question;
  const out = hint?.type === "translation" ? hint.out : [];
  // Which of them they have put where. One taken out from between others leaves a gap, where the
  // next one goes.
  const [all, setPlaced] = useState<(number | null)[]>([]);
  const placed = all.filter((i) => i === null || !out.includes(chunks[i] ?? ""));
  const gap = placed.indexOf(null);
  const locked = busy || result !== null;

  const change = (at: number, chunk: number | null) =>
    placed.map((old, i) => (i === at ? chunk : old));
  const put = (chunk: number) => setPlaced(gap < 0 ? [...placed, chunk] : change(gap, chunk));
  const take = (at: number) =>
    setPlaced(at === placed.length - 1 ? placed.slice(0, -1) : change(at, null));

  // On a small phone there may be no room for all of a long sentence.
  const end = useRef<HTMLSpanElement>(null);
  const { length } = placed;
  useEffect(() => {
    if (length > 0) end.current?.scrollIntoView({ block: "nearest" });
  }, [length]);

  return (
    <Stage
      pace={pace}
      sheet={sheet}
      keys={
        <div lang="en" className="flex flex-wrap gap-2">
          {chunks.map((chunk, i) => (
            <button
              key={i}
              type="button"
              data-key={i + 1}
              disabled={locked || placed.includes(i) || out.includes(chunk)}
              onClick={() => put(i)}
              className={`${chunkClass} disabled:opacity-35`}
            >
              {i < 9 && <KeyHint>{i + 1}</KeyHint>}
              {chunk}
            </button>
          ))}
        </div>
      }
      finish={
        <Finish
          busy={busy}
          empty={length === 0}
          ready={length > 0 && gap < 0}
          onUndo={() => take(length - 1)}
          onSend={() =>
            onAnswer({
              type: "translation",
              text: placed.map((i) => (i === null ? "" : chunks[i])).join(" "),
            })
          }
        />
      }
    >
      <Paper>
        {/* In sight whatever scrolls below it. */}
        <p className="sticky -top-2 z-10 -mx-2 -mt-2 bg-paper px-2 pt-2 text-lg leading-normal">
          {zh}
        </p>
        <div
          lang="en"
          className="mt-2.5 flex min-h-14 flex-wrap items-center gap-2 border-t-(length:--u) border-line pt-3"
        >
          {length === 0 && !result && (
            <p lang="zh-CN" className="text-soft">
              点击下面的词块，组成英文句子。
            </p>
          )}
          {result?.given.type === "translation" && result.solution.type === "translation" ? (
            <p className="text-lg leading-normal">
              <Compared text={result.given.text} right={result.solution.en} />
            </p>
          ) : (
            placed.map((i, at) =>
              i === null ? (
                <button
                  key={`gap ${at}`}
                  type="button"
                  aria-label="空位，点击可删除"
                  onClick={() => setPlaced(placed.filter((_, k) => k !== at))}
                  className={`slot h-9 w-12 ${at === gap ? "[--stone:var(--link)]" : ""}`}
                />
              ) : (
                <button
                  key={i}
                  type="button"
                  aria-label={`${chunks[i] ?? ""}，点击可取消`}
                  disabled={locked}
                  onClick={() => take(at)}
                  className={chunkClass}
                >
                  {chunks[i]}
                </button>
              ),
            )
          )}
          <span ref={end} className="scroll-mb-9" />
        </div>
      </Paper>
    </Stage>
  );
}
