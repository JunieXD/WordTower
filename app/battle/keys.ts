import { type RefObject, useEffect, useState } from "react";

// The numbers press the options, letters spell, S uses the skill, Backspace takes the last piece back,
// Enter sends an answer and goes on after it.
export function useKeys(next: RefObject<HTMLButtonElement | null>) {
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const { target } = event;
      // Held down since the answer was sent: the explanation is still to be read.
      if (event.repeat) {
        if (event.key === "Enter" && target instanceof HTMLButtonElement) event.preventDefault();
        return;
      }
      if (document.querySelector("dialog[open]")) return;
      if (!/^(?:[1-9a-z]|Backspace|Enter)$/i.test(event.key)) return;
      // It presses what the keyboard is at by itself.
      if (event.key === "Enter" && target instanceof Element && target.matches("a, button:enabled"))
        return;
      const button =
        (event.key === "Enter" && next.current) ||
        document.querySelector<HTMLButtonElement>(
          `button[data-key="${event.key.length > 1 ? event.key : event.key.toLowerCase()}"]:not(:disabled)`,
        );
      if (!button) return;
      event.preventDefault();
      button.click();
    }
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [next]);
}

// Whoever presses twice doesn't mean to skip the explanation, which comes up between the two; and what
// went wrong is worth a look, even to someone who goes on out of habit.
const PAUSE = { right: 350, wrong: 800 };

// Once there is a `result` the option that was chosen can't be pressed any more, so the keyboard
// goes to what comes next. That works only after a pause, which this tells.
export function useSettled(
  result: { correct: boolean } | null,
  next: RefObject<HTMLButtonElement | null>,
) {
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!result) return undefined;
    next.current?.focus({ preventScroll: true });
    const timer = setTimeout(() => setSettled(true), PAUSE[result.correct ? "right" : "wrong"]);
    return () => {
      clearTimeout(timer);
      setSettled(false);
    };
  }, [result, next]);
  return settled;
}
