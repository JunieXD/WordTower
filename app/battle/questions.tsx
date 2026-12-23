import { type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { pieces, unmarked } from "../../shared/question.ts";
import type { AnswerResult, AskedQuestion } from "../../shared/run.ts";
import type { Answer } from "../../shared/schemas.ts";
import { Icon } from "../components/icon.tsx";
import { Button, inputClass, Panel } from "../components/ui.tsx";

type Props<T extends AskedQuestion["type"]> = {
  question: Extract<AskedQuestion, { type: T }>;
  // Being marked: nothing can be changed.
  busy: boolean;
  result: AnswerResult | null;
  // What comes up from below once it is answered.
  sheet: ReactNode;
  onAnswer: (answer: Answer) => void;
};

export function QuestionView(props: Props<AskedQuestion["type"]>) {
  const { question, ...rest } = props;
  switch (question.type) {
    case "context":
      return <Context question={question} {...rest} />;
    case "cloze":
      return <Cloze question={question} {...rest} />;
    case "translation":
      return <Translate question={question} {...rest} />;
  }
}

// What there is to read, and below it, always in the same place, what there is to press: `foot`,
// or once it is answered the `sheet`.
function Stage({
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
        <div className="mx-auto flex min-h-full max-w-3xl flex-col gap-4 px-4 pt-4 sm:px-6 sm:pt-6">
          {children}
        </div>
      </div>
      {answered ? sheet : foot}
    </>
  );
}

// The options stay in sight at the bottom while a long story scrolls behind them.
function Options({
  fixed,
  prompt,
  children,
}: {
  fixed: boolean;
  prompt: ReactNode;
  children: ReactNode;
}) {
  return (
    // oxlint-disable-next-line jsx-a11y/no-static-element-interactions
    <div
      onKeyDown={moveFocus}
      className={`-mx-4 mt-auto px-4 pb-4 sm:-mx-6 sm:px-6 md:mt-0 ${fixed ? "walled sticky bottom-0 pt-1" : ""}`}
    >
      <p className="mb-2.5">{prompt}</p>
      <div className="grid grid-cols-2 gap-3 short:grid-cols-4">{children}</div>
    </div>
  );
}

function Foot({ children }: { children: ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-3xl shrink-0 px-4 pt-2 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:px-6">
      {children}
    </div>
  );
}

export function Marked({ children }: { children: ReactNode }) {
  return <mark className="bg-torch px-[0.2em] py-[0.1em] text-char">{children}</mark>;
}

export function Story({ text }: { text: string }) {
  return (
    <p lang="en" className="text-lg">
      {pieces(text).map((piece, i) =>
        piece.marked ? <Marked key={i}>{piece.text}</Marked> : piece.text,
      )}
    </p>
  );
}

function Word({ text, phonetic }: { text: string; phonetic: string }) {
  return (
    <span className="whitespace-nowrap">
      <span lang="en" className="text-lg text-gold">
        {text}
      </span>
      {phonetic !== "" && (
        <span lang="en" className="ml-2 text-soft">
          /{phonetic}/
        </span>
      )}
    </span>
  );
}

// The arrow keys go from one option to the next, which stand in two columns.
function moveFocus(event: KeyboardEvent<HTMLElement>) {
  const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -2, ArrowDown: 2 }[event.key];
  if (step === undefined) return;
  const options = [...event.currentTarget.querySelectorAll("button")];
  const at = options.findIndex((option) => option === document.activeElement);
  const next = options[at < 0 ? 0 : at + step];
  if (!next) return;
  event.preventDefault();
  next.focus();
}

// Which key presses it, where there are keys.
function KeyHint({ children }: { children: ReactNode }) {
  return (
    <kbd aria-hidden className="hidden font-[inherit] text-sm opacity-60 lg:inline">
      {children}
    </kbd>
  );
}

function Context({ question, busy, result, sheet, onAnswer }: Props<"context">) {
  const [chosen, setChosen] = useState<string | null>(null);
  const right = result?.solution.type === "context" ? result.solution.meaning : null;
  const mine = result?.given.type === "context" ? result.given.choice : chosen;

  function lookOf(option: string) {
    if (right === null) return "";
    if (option === right) return "key-right";
    return option === mine ? "key-wrong" : "opacity-45";
  }

  return (
    <Stage sheet={sheet}>
      <Panel>
        <Story text={question.story} />
      </Panel>
      <Options
        fixed={result === null}
        prompt={
          <>
            <Word text={question.word} phonetic={question.phonetic} />
            <span className="ml-2">在这里是什么意思？</span>
          </>
        }
      >
        {question.options.map((option, i) => (
          <button
            key={option}
            type="button"
            data-key={i + 1}
            disabled={busy || result !== null}
            onClick={() => {
              setChosen(option);
              onAnswer({ type: "context", choice: option });
            }}
            className={`key flex min-h-15 items-center gap-3 px-4 py-2 text-left text-lg leading-tight ${lookOf(option)}`}
          >
            <KeyHint>{i + 1}</KeyHint>
            {option}
          </button>
        ))}
      </Options>
    </Stage>
  );
}

function Cloze({ question, busy, result, sheet, onAnswer }: Props<"cloze">) {
  const [filled, setFilled] = useState<(string | null)[]>([null, null, null, null]);
  const words = result?.given.type === "cloze" ? result.given.words : filled;
  const solution = result?.solution.type === "cloze" ? pieces(result.solution.text) : null;
  const answers = solution?.filter((piece) => piece.marked).map((piece) => piece.text);
  const locked = busy || result !== null;
  const next = filled.indexOf(null);
  const last = filled.findLastIndex((word) => word !== null);
  const left = filled.filter((word) => word === null).length;

  return (
    <Stage
      sheet={sheet}
      foot={
        <Foot>
          <Button
            size="lg"
            className="w-full md:w-auto"
            busy={busy}
            disabled={left > 0}
            onClick={() => onAnswer({ type: "cloze", words: filled.map((word) => word ?? "") })}
          >
            {left > 0 ? `还差 ${left} 个空` : "提交"}
          </Button>
        </Foot>
      }
    >
      <Panel>
        <p lang="en" className="text-lg leading-[2.1]">
          {pieces(question.text).map((piece, i) => {
            if (!piece.marked) return piece.text;
            const blank = Number(piece.text) - 1;
            const word = words[blank] ?? null;
            const answer = answers?.[blank];
            const right = answer !== undefined && answer === word;
            const look =
              answer !== undefined
                ? right
                  ? "key key-right"
                  : "key key-wrong"
                : word !== null
                  ? "key key-main"
                  : blank === next && !locked
                    ? "slot text-link [--stone:var(--link)]"
                    : "slot text-soft";
            return (
              <button
                key={i}
                type="button"
                disabled={locked || word === null}
                {...(blank === last && { "data-key": "Backspace" })}
                aria-label={`第 ${blank + 1} 个空${word === null ? "" : `：${word}，点一下拿掉`}`}
                onClick={() => setFilled(filled.map((old, k) => (k === blank ? null : old)))}
                className={`mx-1.5 inline-block min-w-[4em] px-[0.4em] text-center leading-[1.45] ${look}`}
              >
                {word === null ? blank + 1 : answer !== undefined && !right ? <s>{word}</s> : word}
                {answer !== undefined && !right && ` ${answer}`}
              </button>
            );
          })}
        </p>
      </Panel>
      {result === null && (
        <Options fixed prompt="按顺序点单词，填进空里。">
          {question.options.map((option, i) => (
            <button
              key={option}
              type="button"
              lang="en"
              data-key={i + 1}
              disabled={locked || filled.includes(option)}
              onClick={() => setFilled(filled.map((old, k) => (k === next ? option : old)))}
              className="key flex min-h-13 items-center gap-3 px-4 py-2 text-left text-lg leading-tight disabled:opacity-35"
            >
              <KeyHint>{i + 1}</KeyHint>
              {option}
            </button>
          ))}
        </Options>
      )}
    </Stage>
  );
}

const draftKey = (id: number) => `draft:${id}`;

function readDraft(id: number) {
  try {
    return sessionStorage.getItem(draftKey(id)) ?? "";
  } catch {
    return "";
  }
}

// Survives a reload; some browsers don't let pages keep anything, and then it doesn't.
function keepDraft(id: number, text: string) {
  try {
    if (text === "") sessionStorage.removeItem(draftKey(id));
    else sessionStorage.setItem(draftKey(id), text);
  } catch {
    // Nothing to do about it.
  }
}

function Translate({ question, busy, result, sheet, onAnswer }: Props<"translation">) {
  const [text, setText] = useState(() => readDraft(question.id));
  const empty = text.trim() === "";
  const answered = result !== null;
  useEffect(() => {
    if (answered) keepDraft(question.id, "");
  }, [answered, question.id]);
  const submit = () => {
    if (!empty) onAnswer({ type: "translation", text: text.trim() });
  };
  return (
    <Stage
      sheet={sheet}
      foot={
        <Foot>
          <Button
            size="lg"
            className="w-full md:w-auto"
            busy={busy}
            disabled={empty}
            onClick={submit}
          >
            {busy ? "正在批改" : "提交"}
          </Button>
        </Foot>
      }
    >
      <Panel>
        <p className="mb-2 text-soft">
          用 <Word text={question.word} phonetic={question.phonetic} /> 翻译这句话：
        </p>
        <p className="text-lg">{question.zh}</p>
      </Panel>
      <textarea
        lang="en"
        rows={3}
        value={text}
        maxLength={300}
        readOnly={busy || result !== null}
        aria-label="你的英文译文"
        placeholder="写一句完整的英文"
        autoCapitalize="sentences"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="send"
        onChange={(event) => {
          setText(event.target.value);
          keepDraft(question.id, event.target.value);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            submit();
          }
        }}
        className={`${inputClass} mb-4 shrink-0 resize-none p-4! text-lg!`}
      />
    </Stage>
  );
}

// What the model has to say about a translation; undefined while it is thinking.
export type Comment = { comment: string; better: string } | null | undefined;

// What the answer was, and why, with what to press after reading it.
export function Sheet({
  result,
  comment,
  children,
}: {
  result: AnswerResult;
  comment: Comment;
  children: ReactNode;
}) {
  const { correct, given } = result;
  return (
    <section
      className={`window rise z-10 mx-auto flex max-h-[62%] w-full max-w-3xl shrink-0 flex-col md:my-6 ${correct ? "[--stone:#59d98a]" : "[--stone:#ff6f6f]"}`}
    >
      <div className="min-h-0 overflow-y-auto overscroll-contain px-4 pt-4 sm:px-6">
        <p
          className={`mb-1.5 flex items-center gap-[0.5em] text-lg ${correct ? "text-good" : "text-bad"}`}
        >
          <Icon name={correct ? "check" : "close"} />
          {correct ? "答对了" : "没答对"}
          {given.type === "translation" && <span>{given.score} 分</span>}
        </p>
        <Why result={result} comment={comment} />
      </div>
      <div className="flex shrink-0 items-center justify-between gap-4 p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:px-6 md:pb-5">
        {children}
      </div>
    </section>
  );
}

function Why({
  result: { correct, solution, given },
  comment,
}: {
  result: AnswerResult;
  comment: Comment;
}) {
  if (solution.type === "context") {
    return (
      <>
        {!correct && (
          <p>
            <span lang="en">{solution.word}</span> 在这里是“{solution.meaning}”。
          </p>
        )}
        <p>{solution.why}</p>
      </>
    );
  }
  if (solution.type === "cloze") return <p>{solution.zh}</p>;
  if (given.type !== "translation") return null;
  return (
    <div className="grid gap-1.5">
      {given.fault !== undefined && <p>{given.fault}</p>}
      {given.fault === undefined && comment === undefined && (
        <p className="flex items-center gap-[0.5em] text-soft">
          <Icon name="hourglass" />
          点评正在写……
        </p>
      )}
      {comment && comment.comment !== "" && <p>{comment.comment}</p>}
      {comment && comment.better !== "" && comment.better.trim() !== given.text.trim() && (
        <p>
          <span className="text-soft">可以改成：</span>
          <span lang="en">{comment.better}</span>
        </p>
      )}
      <p>
        <span className="text-soft">参考译文：</span>
        <span lang="en">{unmarked(solution.en)}</span>
      </p>
    </div>
  );
}
