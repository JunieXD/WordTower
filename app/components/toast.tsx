import { useEffect, useState } from "react";
import { Icon } from "./icon.tsx";

const LOOKS = {
  good: { icon: "check", className: "text-good", stays: 2500 },
  bad: { icon: "close", className: "text-bad", stays: 4500 },
  wait: { icon: "hourglass", className: "", stays: 4500 },
} as const;
type Look = keyof typeof LOOKS;

// A line at the top that says how something went and goes away by itself.
type Toast = { id: number; text: string; look: Look };

let show: ((toast: Toast) => void) | null = null;
// Said while the page was still coming up.
let early: Toast | null = null;
let count = 0;

export function toast(text: string, look: Look = "good") {
  const said = { id: ++count, text, look };
  if (show) show(said);
  else early = said;
}

export function Toasts() {
  const [current, setCurrent] = useState<Toast | null>(null);
  useEffect(() => {
    show = setCurrent;
    if (early) show(early);
    early = null;
    return () => {
      show = null;
    };
  }, []);
  useEffect(() => {
    if (!current) return undefined;
    const timer = setTimeout(() => setCurrent(null), LOOKS[current.look].stays);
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
            name={LOOKS[current.look].icon}
            className={`mt-[0.3em] ${LOOKS[current.look].className}`}
          />
          {current.text}
        </p>
      )}
    </div>
  );
}
