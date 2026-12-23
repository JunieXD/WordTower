import { useEffect, useState } from "react";
import { Icon } from "./icon.tsx";

// A line at the top that says how something went and goes away by itself.
type Toast = { id: number; text: string; bad: boolean };

let show: ((toast: Toast) => void) | null = null;
let count = 0;

export function toast(text: string, bad = false) {
  show?.({ id: ++count, text, bad });
}

export function Toasts() {
  const [current, setCurrent] = useState<Toast | null>(null);
  useEffect(() => {
    show = setCurrent;
    return () => {
      show = null;
    };
  }, []);
  useEffect(() => {
    if (!current) return undefined;
    const timer = setTimeout(() => setCurrent(null), current.bad ? 4500 : 2500);
    return () => clearTimeout(timer);
  }, [current]);
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed inset-x-0 top-[calc(1.25rem+env(safe-area-inset-top))] z-50 flex justify-center px-5"
    >
      {current && (
        <p key={current.id} className="window rise flex max-w-md gap-[0.6em] px-5 py-3">
          <Icon
            name={current.bad ? "close" : "check"}
            className={`mt-[0.3em] ${current.bad ? "text-bad" : "text-good"}`}
          />
          {current.text}
        </p>
      )}
    </div>
  );
}
