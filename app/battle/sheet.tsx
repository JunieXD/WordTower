import type { ReactNode } from "react";
import type { AnswerResult } from "../../shared/run.ts";
import { Icon } from "../components/icon.tsx";
import { Verdict } from "../components/ui.tsx";
import { Why } from "./detail.tsx";
import { Effects } from "./effects.tsx";

// What the answer was, and why, with what to press after reading it. `aside`: what else there is to
// do about the question.
export function Sheet({
  result,
  aside,
  children,
}: {
  result: AnswerResult;
  aside: ReactNode;
  children: ReactNode;
}) {
  const { correct, given, events } = result;
  const up = events.find((event) => event.type === "level_up");
  return (
    <section
      className={`window rise z-10 mx-auto flex max-h-[60%] w-full shrink-0 flex-col md:mt-2 md:mb-6 md:w-[calc(min(100%,48rem)-12*var(--spacing))] short:m-0 short:max-h-none short:flex-1 ${correct ? "[--stone:#59d98a]" : "[--stone:#ff6f6f]"}`}
    >
      <div className="min-h-0 overflow-y-auto overscroll-contain px-4 pt-3 sm:px-6 sm:pt-4">
        <div className="flex items-start justify-between gap-4">
          <div className="flex flex-wrap items-center gap-x-5">
            <p className={`iconed text-lg ${correct ? "text-good" : "text-bad"}`}>
              <Verdict right={correct} />
              {correct ? "回答正确" : "回答错误"}
            </p>
            {up && (
              <p className="iconed text-gold">
                <Icon name="gem" />
                升至 {up.level} 级，获得 {up.coins} 金币
              </p>
            )}
          </div>
          <div className="-mr-2 flex shrink-0">{aside}</div>
        </div>
        <Why solution={result.solution} given={given} correct={correct} />
        <Effects events={events} hero={result.run.fight.hero} />
      </div>
      <div className="flex shrink-0 px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:justify-end sm:px-6 sm:pb-4">
        {children}
      </div>
    </section>
  );
}
