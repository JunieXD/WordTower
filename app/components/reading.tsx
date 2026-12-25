import { type MouseEvent, type ReactNode, use, useEffect, useRef, useState } from "react";
import { pieces } from "../../shared/question.ts";
import { keep, kept } from "../kept.ts";
import { LookingUp } from "./hold.ts";
import { LookUp, NotYet } from "./look-up.tsx";

const USED = "looked-up";
const WORD = /(\p{Script=Latin}+(?:[-'’]\p{Script=Latin}+)*)/u;

// The words of a text, for Reading to tell which one is tapped.
export function Words({ children }: { children: string }) {
  return children.split(WORD).map((part, i) =>
    i % 2 === 1 ? (
      <span key={i} data-word="">
        {part}
      </span>
    ) : (
      part
    ),
  );
}

function Marked({ children }: { children: ReactNode }) {
  return <mark className="scroll-my-12 bg-torch px-[0.2em] py-[0.1em] text-char">{children}</mark>;
}

// A story with its word marked.
export function Story({ text, secret }: { text: string; secret: string[] }) {
  return (
    <Reading secret={secret}>
      {pieces(text).map((piece, i) =>
        piece.marked ? (
          <Marked key={i}>
            <Words>{piece.text}</Words>
          </Marked>
        ) : (
          <Words key={i}>{piece.text}</Words>
        ),
      )}
    </Reading>
  );
}

// The word that was tapped, and where on the screen its line and its box go.
type Tapped = {
  on: HTMLElement;
  word: string;
  // The one the story is about.
  marked: boolean;
  line: { left: number; top: number; width: number };
  box: { left: number; width: number; maxHeight: number; top?: number; bottom?: number };
};

const WIDEST = 360;
const TALLEST = 240;
const GAP = 10;

function placeOf(word: HTMLElement, whole: HTMLElement): Pick<Tapped, "line" | "box"> {
  const at = word.getBoundingClientRect();
  const all = whole.getBoundingClientRect();
  const width = Math.min(all.width, WIDEST);
  const middle = at.left + at.width / 2;
  const left = Math.max(all.left, Math.min(middle - width / 2, all.right - width));
  // Above, where they have read already, and not on what there is to press below.
  const above = at.top - 2 * GAP;
  const below = innerHeight - at.bottom - 2 * GAP;
  return {
    line: { left: at.left, top: at.bottom, width: at.width },
    box:
      above >= TALLEST / 2 || above > below
        ? { left, width, bottom: innerHeight - at.top + GAP, maxHeight: Math.min(above, TALLEST) }
        : { left, width, top: at.bottom + GAP, maxHeight: Math.min(below, TALLEST) },
  };
}

// English to read: a word that is tapped says what it means, but for the `secret` ones, which are
// being asked about.
export function Reading({
  leading = "leading-normal sm:leading-[1.75]",
  secret,
  children,
}: {
  leading?: string;
  secret: string[];
  children: ReactNode;
}) {
  const whole = useRef<HTMLDivElement>(null);
  const [tapped, setTapped] = useState<Tapped | null>(null);
  // Stays till the next text, or this one would move under their finger.
  const [used] = useState(() => kept(USED) !== null);

  const looking = use(LookingUp);
  const open = tapped !== null;
  useEffect(() => {
    if (!open) return undefined;
    looking(true);
    return () => looking(false);
  }, [open, looking]);

  function look({ target }: MouseEvent) {
    const word = target instanceof Element && target.closest<HTMLElement>("[data-word]");
    const again = word && tapped?.word === word.textContent;
    if (!word || !whole.current || again) {
      setTapped(null);
      return;
    }
    setTapped({
      on: word,
      word: word.textContent,
      marked: word.closest("mark") !== null,
      ...placeOf(word, whole.current),
    });
    keep(USED, "1");
  }

  useEffect(() => {
    if (!tapped) return undefined;
    const { on, line } = tapped;
    const close = () => setTapped(null);
    const onPress = ({ target }: PointerEvent) => {
      if (!(target instanceof Node && whole.current?.contains(target))) close();
    };
    // The box would stay where it is while the text goes.
    const onScroll = () => {
      if (Math.abs(on.getBoundingClientRect().bottom - line.top) > 1) close();
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      // Only this, not the dialog the text may be in.
      event.preventDefault();
      close();
    };
    addEventListener("pointerdown", onPress);
    addEventListener("scroll", onScroll, { capture: true });
    addEventListener("keydown", onKey);
    addEventListener("resize", close);
    return () => {
      removeEventListener("pointerdown", onPress);
      removeEventListener("scroll", onScroll, { capture: true });
      removeEventListener("keydown", onKey);
      removeEventListener("resize", close);
    };
  }, [tapped]);

  return (
    <div ref={whole}>
      {secret.length > 0 && !used && (
        <p className="mb-2 text-sm text-soft short:hidden">点击不认识的单词可以查看释义。</p>
      )}
      {/* To have every word in the way of the Tab key would make the page useless without a mouse. */}
      {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions */}
      <p lang="en" className={`touch-manipulation text-lg ${leading}`} onClick={look}>
        {children}
      </p>
      {tapped && (
        <>
          <i className="pointer-events-none fixed h-(--u) bg-link" style={tapped.line} />
          <output className="window fixed z-20 overflow-y-auto px-4 py-3" style={tapped.box}>
            {tapped.marked && secret.length > 0 ? (
              <NotYet />
            ) : (
              <LookUp key={tapped.word} word={tapped.word} secret={secret} />
            )}
          </output>
        </>
      )}
    </div>
  );
}
