import type { ReactNode } from "react";
import { unmarked } from "../../shared/question.ts";
import type { AnswerResult } from "../../shared/run.ts";
import { Icon } from "../components/icon.tsx";
import { sensesOf } from "../components/word.tsx";

// What the answer was, and why, with what to press after reading it.
export function Sheet({ result, children }: { result: AnswerResult; children: ReactNode }) {
  const { correct, given, events } = result;
  const up = events.find((event) => event.type === "level_up");
  return (
    <section
      className={`window rise z-10 mx-auto flex max-h-[62%] w-full max-w-3xl shrink-0 flex-col md:my-6 short:my-0 ${correct ? "[--stone:#59d98a]" : "[--stone:#ff6f6f]"}`}
    >
      <div className="min-h-0 overflow-y-auto overscroll-contain px-4 pt-4 sm:px-6">
        <div className="mb-1.5 flex flex-wrap items-center gap-x-6 text-lg">
          <p className={`flex items-center gap-[0.5em] ${correct ? "text-good" : "text-bad"}`}>
            <Icon name={correct ? "check" : "close"} />
            {correct ? "答对了" : "没答对"}
            {given.type === "translation" && <span>{given.score} 分</span>}
          </p>
          {up && (
            <p className="flex items-center gap-[0.5em] text-gold">
              <Icon name="gem" />
              升到 {up.level} 级，送 {up.coins} 金币
            </p>
          )}
        </div>
        <Why solution={result.solution} given={given} brief={correct} />
      </div>
      <div className="flex shrink-0 items-center justify-between gap-4 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:px-6 md:pb-5">
        {children}
      </div>
    </section>
  );
}

// The answer to a question, and why. `brief` for someone who has just chosen the right one, and
// sees it.
export function Why({
  solution,
  given,
  brief = false,
}: Pick<AnswerResult, "solution" | "given"> & { brief?: boolean }) {
  if (solution.type === "context") {
    return (
      <>
        {!brief && (
          <p>
            <span lang="en">{solution.word}</span> 在这里是“{solution.meaning}”。
          </p>
        )}
        <p>{solution.why}</p>
      </>
    );
  }
  if (solution.type === "cloze") {
    const filled = given.type === "cloze" ? given.words : [];
    return (
      <>
        <ul className="mb-2 grid gap-1">
          {solution.words.map(({ text, meaning }, i) => {
            const right = filled[i] === text;
            return (
              <li key={text} className="flex items-baseline gap-[0.5em]">
                <Icon
                  name={right ? "check" : "close"}
                  className={`self-center ${right ? "text-good" : "text-bad"}`}
                />
                <span lang="en">{text}</span>
                <span className="min-w-0 truncate text-soft">{sensesOf(meaning)[0]}</span>
              </li>
            );
          })}
        </ul>
        <p>{solution.zh}</p>
      </>
    );
  }
  if (given.type !== "translation") return null;
  const { text, fault, comment, better = "" } = given;
  const reference = unmarked(solution.en);
  return (
    <div className="grid gap-1.5">
      <p>{fault ?? comment}</p>
      {better.trim() !== text.trim() && better !== "" && better !== reference && (
        <p>
          <span className="text-soft">可以改成：</span>
          <span lang="en">{better}</span>
        </p>
      )}
      <p>
        <span className="text-soft">参考译文：</span>
        <span lang="en">{reference}</span>
      </p>
    </div>
  );
}
