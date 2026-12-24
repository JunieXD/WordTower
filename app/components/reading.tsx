import { type MouseEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { pieces } from "../../shared/question.ts";
import { api, ask, messageOf, type Sense } from "../api.ts";
import { keep, kept } from "../kept.ts";
import { isGuest } from "../session.ts";
import { Icon } from "./icon.tsx";
import { toast } from "./toast.tsx";
import { Button } from "./ui.tsx";
import { Meanings, WordHead } from "./word.tsx";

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
  return <mark className="bg-torch px-[0.2em] py-[0.1em] text-char">{children}</mark>;
}

// A story with its word marked.
export function Story({ text, secret }: { text: string; secret: string[] }) {
  return (
    <Reading className="text-lg" secret={secret}>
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
  className,
  secret,
  children,
}: {
  className: string;
  secret: string[];
  children: ReactNode;
}) {
  const whole = useRef<HTMLDivElement>(null);
  const [tapped, setTapped] = useState<Tapped | null>(null);
  // Stays till the next text, or this one would move under their finger.
  const [used] = useState(() => kept(USED) !== null);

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
    const onKey = ({ key }: KeyboardEvent) => {
      if (key === "Escape") close();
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
        <p className="mb-2 text-sm text-soft short:hidden">不认识的词，点一下就能查。</p>
      )}
      {/* To have every word in the way of the Tab key would make the page useless without a mouse. */}
      {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions */}
      <p lang="en" className={`touch-manipulation ${className}`} onClick={look}>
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

const NotYet = () => <p>先猜猜它的意思，答完就能查。</p>;

// As many as fit.
const MOST = 2;

function LookUp({ word, secret }: { word: string; secret: string[] }) {
  const [found, setFound] = useState<Sense[] | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  useEffect(() => {
    let late = false;
    async function look() {
      try {
        const senses = await ask(api.words.look.$get({ query: { word } }));
        if (!late) setFound(senses);
      } catch (error) {
        if (!late) setFailure(messageOf(error));
      }
    }
    void look();
    return () => {
      late = true;
    };
  }, [word]);

  if (failure !== null) return <p className="text-bad">{failure}</p>;
  if (!found) return <p className="text-soft">正在查</p>;
  if (found.length === 0) {
    return (
      <p className="text-soft">
        {/^\p{Lu}/u.test(word) ? "词典里没有，多半是名字。" : "词典里没有这个词。"}
      </p>
    );
  }
  // In whatever form it stands there: "made" gives away "make".
  if (found.some(({ text }) => secret.some((one) => one.toLowerCase() === text.toLowerCase()))) {
    return <NotYet />;
  }
  return (
    <div className="grid gap-3">
      {found.slice(0, MOST).map((sense) => (
        <div key={sense.id}>
          <div className="flex items-start justify-between gap-3">
            <p>
              <WordHead word={sense} />
            </p>
            {!isGuest() && <Note sense={sense} />}
          </div>
          <Meanings of={sense.meaning} most={3} />
        </div>
      ))}
    </div>
  );
}

// Puts a word into the notebook, one of their libraries, to be asked about soon.
function Note({ sense: { id, text, asked, noted } }: { sense: Sense }) {
  const [state, setState] = useState<"plus" | "hourglass" | "check">(noted ? "check" : "plus");
  async function note() {
    setState("hourglass");
    try {
      await ask(api.libraries.notebook[":id"].$put({ param: { id: String(id) } }));
      setState("check");
      toast(asked ? "记到生词本了，闯塔时会考到" : "记到生词本了，不过还没有题，不会考到");
    } catch (error) {
      setState("plus");
      toast(messageOf(error), "bad");
    }
  }
  return (
    <Button
      size="sm"
      look="plain"
      disabled={state !== "plus"}
      aria-label={state === "check" ? `${text} 在生词本里` : `把 ${text} 记到生词本`}
      onClick={() => void note()}
    >
      <Icon name={state} />
    </Button>
  );
}
