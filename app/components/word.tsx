import { type ReactNode, useState } from "react";
import { Icon } from "./icon.tsx";
import { Say } from "./say.tsx";

// What the dictionary says, line by line: "n. 船，舰". It has the terms of trades too, "[计] 后端",
// which nobody learning English is after.
export function sensesOf(meaning: string) {
  const lines = meaning.split("\n");
  const common = lines.filter((line) => !line.startsWith("["));
  return (common.length > 0 ? common : lines).map((line) => line.replaceAll(", ", "，"));
}

export function Meanings({ of, most }: { of: string; most: number }) {
  return sensesOf(of)
    .slice(0, most)
    .map((line) => <p key={line}>{line}</p>);
}

// A word, how it sounds, and a button to hear it.
export function WordHead({
  word: { text, phonetic },
  className = "",
}: {
  word: { text: string; phonetic: string };
  className?: string;
}) {
  return (
    <>
      <span lang="en" className={`mr-1 text-lg ${className}`}>
        {text}
      </span>{" "}
      <span className="whitespace-nowrap">
        {phonetic !== "" && <span className="text-soft">/{phonetic}/</span>}
        <Say word={text} />
      </span>
    </>
  );
}

// One of a list of words, with a `remark` before what it means, and at the end what there is to say
// or do about it. Pressed, it opens, with all it means and the `details`.
export function WordRow({
  word,
  remark,
  details,
  children,
}: {
  word: { text: string; phonetic: string; meaning: string };
  remark?: ReactNode;
  details?: ReactNode;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [first, ...others] = sensesOf(word.meaning);
  return (
    <li className="border-t-[length:var(--u)] border-line">
      <div className="relative flex items-center gap-3 py-2.5">
        {/* All of the line, under the other buttons on it. */}
        <button
          type="button"
          aria-expanded={open}
          aria-label={`${word.text} 的全部释义`}
          onClick={() => setOpen(!open)}
          className="absolute inset-0 focus-visible:outline-offset-0"
        />
        <div className="min-w-0 flex-1">
          <p>
            <WordHead word={word} />
          </p>
          <p className={`text-sm text-soft lg:text-base ${open ? "" : "truncate"}`}>
            {remark}
            {first}
          </p>
          {open &&
            others.map((line) => (
              <p key={line} className="text-sm text-soft lg:text-base">
                {line}
              </p>
            ))}
        </div>
        <div className="pointer-events-none relative shrink-0 [&_button]:pointer-events-auto">
          {children}
        </div>
        {details !== undefined && (
          <Icon name="next" className={`text-soft ${open ? "rotate-90" : ""}`} />
        )}
      </div>
      {open && details}
    </li>
  );
}
