import type { ReactNode } from "react";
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

// One of a list of words, with a remark before what it means, and at the end what there is to say or
// do about it.
export function WordRow({
  word,
  remark,
  children,
}: {
  word: { text: string; phonetic: string; meaning: string };
  remark?: ReactNode;
  children: ReactNode;
}) {
  return (
    <li className="flex items-center gap-3 border-t-[length:var(--u)] border-line py-2.5">
      <div className="min-w-0 flex-1">
        <p>
          <WordHead word={word} />
        </p>
        <p className="truncate text-sm text-soft lg:text-base">
          {remark}
          {sensesOf(word.meaning)[0]}
        </p>
      </div>
      {children}
    </li>
  );
}
