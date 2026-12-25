import { type KeyboardEvent, type ReactNode, useEffect, useRef } from "react";
import type { AnswerResult, AskedQuestion, Hint } from "../../shared/run.ts";
import type { Answer } from "../../shared/schemas.ts";

// What the three kinds of questions have in common.

export type Props<T extends AskedQuestion["type"]> = {
  question: Extract<AskedQuestion, { type: T }>;
  // Being marked: nothing can be changed.
  busy: boolean;
  result: AnswerResult | null;
  // What the mage has given away.
  hint: Hint | null;
  // What comes up from below once it is answered.
  sheet: ReactNode;
  onAnswer: (answer: Answer) => void;
};

// What there is to read, and below it, always in the same place, what there is to press: `foot`,
// or once it is answered the `sheet`.
export function Stage({
  foot,
  sheet,
  children,
}: {
  foot?: ReactNode;
  sheet: ReactNode;
  children: ReactNode;
}) {
  const scroller = useRef<HTMLDivElement>(null);
  const answered = Boolean(sheet);
  // The sheet takes room from the rest, of which the end is what matters by then.
  useEffect(() => {
    if (answered) scroller.current?.scrollTo({ top: scroller.current.scrollHeight });
  }, [answered]);
  return (
    <>
      <div
        ref={scroller}
        // Nothing in it takes the keyboard any more, which then scrolls it.
        {...(answered && { tabIndex: 0 })}
        className="min-h-0 flex-1 overflow-y-auto overscroll-contain md:flex-initial"
      >
        <div className="mx-auto flex min-h-full max-w-3xl flex-col gap-4 px-4 pt-4 sm:px-6 sm:pt-6 short:gap-2 short:pt-3">
          {children}
        </div>
      </div>
      {answered ? sheet : foot}
    </>
  );
}

export function Foot({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-3xl shrink-0 px-4 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:px-6">
      {children}
    </div>
  );
}

// Four to choose from.
export function Options({ prompt, children }: { prompt: ReactNode; children: ReactNode }) {
  return (
    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions
    <div onKeyDown={moveFocus}>
      <p className="mb-2.5">{prompt}</p>
      <div className="grid grid-cols-2 gap-3 short:grid-cols-4">{children}</div>
    </div>
  );
}

// The arrow keys go from one option to the next, which stand in two columns.
function moveFocus(event: KeyboardEvent<HTMLElement>) {
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -2, ArrowDown: 2 }[event.key];
  if (step === undefined) return;
  const options = [...event.currentTarget.querySelectorAll<HTMLElement>("[data-key]")];
  const at = options.findIndex((option) => option === document.activeElement);
  const next = options[at < 0 ? 0 : at + step];
  if (!next) return;
  event.preventDefault();
  next.focus();
}

// Which key presses it, where there are keys.
export function KeyHint({ children }: { children: ReactNode }) {
  return (
    <kbd aria-hidden className="hidden font-[inherit] text-sm opacity-60 lg:inline">
      {children}
    </kbd>
  );
}
