import { type KeyboardEvent, type ReactNode, type Ref, use, useEffect, useRef } from "react";
import type { AnswerResult, AskedQuestion, Hint } from "../../shared/run.ts";
import type { Answer } from "../../shared/schemas.ts";
import { LookBack } from "../components/hold.ts";
import { Icon } from "../components/icon.tsx";
import { Button, Panel } from "../components/ui.tsx";

// What all kinds of questions have in common.

export type Props<T extends AskedQuestion["type"]> = {
  question: Extract<AskedQuestion, { type: T }>;
  // Being marked: nothing can be changed.
  busy: boolean;
  result: AnswerResult | null;
  // What the mage has given away.
  hint: Hint | null;
  // How the time stands, and the skill.
  pace: ReactNode;
  // What comes up from below once it is answered.
  sheet: ReactNode;
  onAnswer: (answer: Answer) => void;
};

// The window with the question in it, and in its corner the way back to the one before.
export function Paper({ children }: { children: ReactNode }) {
  const lookBack = use(LookBack);
  return (
    <Panel className="p-4! sm:p-5!">
      {lookBack && (
        <button
          type="button"
          onClick={lookBack}
          // Above a line that stays in sight while the rest scrolls (translate.tsx).
          className="linked relative z-20 float-right -mt-3 -mr-2 mb-0.5 ml-2 h-11 px-2 text-sm"
        >
          上一题
        </button>
      )}
      {children}
    </Panel>
  );
}

// What there is to read, which scrolls by itself, and below it, always in the same place and under
// the thumb of whoever holds a phone, what there is to press: `keys` and what `finish`es the answer, or
// once it is answered the `sheet`, so that the question stays where it was. Where there isn't room for
// all, the text gives way first, down to a few lines, and then the keys, which scroll as well.
export function Stage({
  pace,
  keys,
  finish,
  sheet,
  children,
}: {
  pace: ReactNode;
  keys: ReactNode;
  finish?: ReactNode;
  sheet: ReactNode;
  children: ReactNode;
}) {
  const answered = Boolean(sheet);
  // The word it was about, or what was put in the wrong place, may be out of sight. It may also be
  // gliding still to the last blank: that has to stop, and only the next frame says where.
  const scroller = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const { current } = scroller;
    if (!answered || !current) return undefined;
    current.scrollTo({ top: current.scrollTop });
    const frame = requestAnimationFrame(() =>
      current.querySelector("mark, .key-wrong")?.scrollIntoView({ block: "nearest" }),
    );
    return () => cancelAnimationFrame(frame);
  }, [answered]);
  return (
    <div className="flex min-h-0 flex-1 flex-col short:mx-auto short:w-full short:max-w-4xl short:flex-row">
      <div
        ref={scroller}
        // Nothing in it takes the keyboard any more, which then scrolls it.
        {...(answered && { tabIndex: 0 })}
        className="min-h-24 flex-1 overflow-y-auto overscroll-contain md:flex-initial md:shrink-999 short:flex-1"
      >
        <div className="mx-auto max-w-3xl px-3.5 py-3.5 sm:px-6 md:pt-6">{children}</div>
      </div>
      {sheet ?? (
        <div className="mx-auto flex min-h-0 w-full max-w-3xl flex-col gap-2 px-3.5 pt-1 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:px-6 short:flex-1 short:pt-3">
          {pace}
          {/* With room for the edges of the keys, which would be cut off. */}
          <div className="-m-1 min-h-0 overflow-y-auto overscroll-contain p-1">{keys}</div>
          {finish}
        </div>
      )}
    </div>
  );
}

// What to do with them.
export function Prompt({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <p className={`mb-2 text-sm text-soft sm:text-base ${className}`}>{children}</p>;
}

// Four to choose from.
export function Options({ children }: { children: ReactNode }) {
  return (
    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions
    <div onKeyDown={moveFocus} className="grid grid-cols-2 gap-2.5 sm:gap-3">
      {children}
    </div>
  );
}
export const optionClass =
  "key flex min-h-13 items-center gap-3 px-4 py-1.5 text-left text-lg leading-tight sm:min-h-15 low:min-h-11 short:min-h-11";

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

// Below what an answer is put together from: takes the last piece back, or sends what there is.
export function Finish({
  busy,
  empty,
  ready,
  onUndo,
  onSend,
  ref,
}: {
  busy: boolean;
  empty: boolean;
  ready: boolean;
  onUndo: () => void;
  onSend: () => void;
  ref?: Ref<HTMLButtonElement>;
}) {
  return (
    <div className="mt-1 flex shrink-0 gap-3 sm:justify-end">
      <Button
        look="plain"
        size="lg"
        aria-label="撤回"
        data-key="Backspace"
        disabled={busy || empty}
        onClick={onUndo}
      >
        <Icon name="undo" />
      </Button>
      <Button
        ref={ref}
        size="lg"
        data-key="Enter"
        className="flex-1 sm:max-w-60"
        busy={busy}
        disabled={!ready}
        onClick={onSend}
      >
        提交
      </Button>
    </div>
  );
}

// Which key presses it, where there are keys.
export function KeyHint({ children }: { children: ReactNode }) {
  return (
    <kbd aria-hidden className="hidden font-[inherit] text-sm opacity-60 lg:inline">
      {children}
    </kbd>
  );
}
