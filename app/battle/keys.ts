import { type RefObject, useEffect, useState } from "react";

// The numbers press the options, S uses the skill, Backspace takes the last word back, Enter goes on.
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
      const typing = target instanceof HTMLTextAreaElement || target instanceof HTMLInputElement;
      if (typing && !target.readOnly) return;
      if (/^(?:[1-4s]|Backspace)$/.test(event.key)) {
        document
          .querySelector<HTMLButtonElement>(`button[data-key="${event.key}"]:not(:disabled)`)
          ?.click();
      } else if (event.key === "Enter" && next.current && !(target instanceof HTMLButtonElement)) {
        event.preventDefault();
        next.current.click();
      }
    }
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [next]);
}

// Once there is a `result` the option that was chosen can't be pressed any more, so the keyboard
// goes to what comes next. That works only after a moment, which this tells: whoever presses twice
// doesn't mean to skip the explanation, which comes up between the two.
export function useSettled(result: object | null, next: RefObject<HTMLButtonElement | null>) {
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!result) return undefined;
    next.current?.focus({ preventScroll: true });
    const timer = setTimeout(() => setSettled(true), 350);
    return () => {
      clearTimeout(timer);
      setSettled(false);
    };
  }, [result, next]);
  return settled;
}
