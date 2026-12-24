import { useEffect, useRef, useState } from "react";
import { Link, useRevalidator } from "react-router";
import type { AnswerResult, RunView } from "../../shared/run.ts";
import type { Answer } from "../../shared/schemas.ts";
import { api, ApiError, ask, messageOf } from "../api.ts";
import { Icon } from "../components/icon.tsx";
import { toast } from "../components/toast.tsx";
import { Button } from "../components/ui.tsx";
import { soundIsOn, turnSound } from "../sound.ts";
import { Ending, Stopped, useSummary } from "./ending.tsx";
import { QuestionView } from "./questions.tsx";
import { Rate } from "./rate.tsx";
import { Scene, type SceneHandle } from "./scene.tsx";
import { Sheet } from "./sheet.tsx";

// Reasons for an answer to be refused after which the run is somewhere else than here: answered on
// another device, past six in the morning, another question in place of one that can't be marked, or
// a limit reached. It goes on from where it is now.
const MOVED_ON = ["question_changed", "day_over", "question_replaced", "trial_over", "day_full"];

// A run from where it was entered on: it starts over when that is somewhere else, as when another
// device has gone further.
export function Battle({ entered }: { entered: RunView }) {
  const { id, questionNo, question } = entered;
  return <Fight key={`${id}:${questionNo}:${question?.id ?? ""}`} entered={entered} />;
}

// Asks, shows what each answer did and why, and goes on, to the end of the run. The next question
// comes with the answer to the last, so going on never waits.
function Fight({ entered }: { entered: RunView }) {
  const [run, setRun] = useState(entered);
  const [result, setResult] = useState<AnswerResult | null>(null);
  const [sending, setSending] = useState(false);
  const [over, setOver] = useState(false);
  const scene = useRef<SceneHandle>(null);
  const next = useRef<HTMLButtonElement>(null);
  // When the question came, to tell how long the answer took.
  const since = useRef(0);
  const { revalidate } = useRevalidator();
  const daily = run.day !== null;

  useEffect(() => {
    scene.current?.enter();
    since.current = performance.now();
  }, []);

  // The option that was chosen can't be pressed any more, so the keyboard goes to what comes next.
  // But only after a moment: whoever presses twice doesn't mean to skip the explanation, which comes
  // up between the two.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (!result) return undefined;
    next.current?.focus({ preventScroll: true });
    const timer = setTimeout(() => setSettled(true), 350);
    return () => {
      clearTimeout(timer);
      setSettled(false);
    };
  }, [result]);

  async function answer(given: Answer) {
    if (sending || result) return;
    setSending(true);
    try {
      const reply = await ask(
        api.runs[":id"].answers.$post({
          param: { id: String(run.id) },
          json: {
            no: run.questionNo,
            answer: given,
            ms: Math.round(performance.now() - since.current),
          },
        }),
      );
      if (reply.run.questionNo !== run.questionNo + 1) {
        toast("这一局在别处已经往前走了，从那里接着来");
        await revalidate();
        return;
      }
      setResult(reply);
      scene.current?.play(reply.events);
    } catch (error) {
      toast(messageOf(error), "bad");
      if (error instanceof ApiError && MOVED_ON.includes(error.code)) await revalidate();
    } finally {
      setSending(false);
    }
  }

  function goOn() {
    if (!result || !settled) return;
    if (result.run.ended) {
      setOver(true);
      return;
    }
    const climb = result.events.find((event) => event.type === "climb");
    if (climb) scene.current?.climb(climb);
    setRun(result.run);
    setResult(null);
    since.current = performance.now();
  }

  // The numbers press the options, Backspace takes the last word back, Enter goes on.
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
      if (target instanceof HTMLTextAreaElement && !target.readOnly) return;
      if (/^(?:[1-4]|Backspace)$/.test(event.key)) {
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
  }, []);

  const summary = useSummary(result?.run.ended === true ? run.id : null);
  const { question, stop } = run;
  function below() {
    // All at once, or what comes later would move what they are about to press.
    if (over && summary !== undefined) {
      return <Ending run={result?.run ?? run} summary={summary} />;
    }
    if (stop) return <Stopped run={run} stop={stop} />;
    if (!question) return null;
    return (
      <QuestionView
        key={run.questionNo}
        question={question}
        busy={sending}
        result={result}
        onAnswer={(given) => void answer(given)}
        sheet={
          result && (
            <Sheet result={result}>
              <Rate key={question.id} questionId={question.id} />
              <Button
                ref={next}
                size="lg"
                aria-disabled={!settled}
                busy={over}
                className="flex-1 sm:max-w-60"
                onClick={goOn}
              >
                {result.run.ended ? "看结算" : "继续"}
                <Icon name="next" />
              </Button>
            </Sheet>
          )
        }
      />
    );
  }
  return (
    <main className="flex h-[calc(100*var(--vh))] flex-col">
      <div className="relative z-10 shrink-0 shadow-[0_var(--u)_var(--stone),0_calc(2*var(--u))_var(--edge)]">
        <Scene
          ref={scene}
          daily={daily}
          start={{
            floor: entered.floor,
            hp: entered.hp,
            maxHp: entered.maxHp,
            enemyHp: entered.enemyHp,
            enemyMaxHp: entered.enemyMaxHp,
          }}
        />
        <Link
          to="/home"
          aria-label="回到主页，进度会保留"
          className="key absolute bottom-4 left-4 grid size-10 place-items-center"
        >
          <Icon name="back" />
        </Link>
        <SoundKey />
      </div>
      {below()}
    </main>
  );
}

function SoundKey() {
  const [on, setOn] = useState(soundIsOn);
  return (
    <button
      type="button"
      aria-label="音效"
      aria-pressed={on}
      onClick={() => {
        turnSound(!on);
        setOn(!on);
      }}
      className="key absolute right-4 bottom-4 grid size-10 place-items-center"
    >
      <Icon name={on ? "sound" : "muted"} />
    </button>
  );
}
