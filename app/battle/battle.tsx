import { type ReactNode, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useRevalidator } from "react-router";
import { canAfford } from "../../shared/battle.ts";
import { DAILY_QUESTIONS, type Stop } from "../../shared/limits.ts";
import { markedWords } from "../../shared/question.ts";
import type { AnswerResult, RunView } from "../../shared/run.ts";
import type { Answer } from "../../shared/schemas.ts";
import { api, ApiError, ask, type Me, messageOf, type RunDetail } from "../api.ts";
import { AccountForm } from "../components/account-form.tsx";
import { Icon } from "../components/icon.tsx";
import { Say } from "../components/say.tsx";
import { toast } from "../components/toast.tsx";
import { Button, ButtonLink, Panel } from "../components/ui.tsx";
import { sensesOf } from "../components/word.tsx";
import { refreshMe, setMe } from "../session.ts";
import { soundIsOn, turnSound } from "../sound.ts";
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
      toast(messageOf(error), true);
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

  const { question, stop } = run;
  function below() {
    if (over) return <Ending run={result?.run ?? run} />;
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

function Below({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      <div className="rise mx-auto grid max-w-3xl gap-6 px-4 pt-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:px-6">
        {children}
      </div>
    </div>
  );
}

// In the middle of a run, when someone has had all they can for now. It waits for them.
function Stopped({ run, stop }: { run: RunView; stop: Stop }) {
  const { revalidate } = useRevalidator();
  if (stop === "day") {
    return (
      <Below>
        <Panel>
          <h2 className="mb-2 text-xl">今天答了 {DAILY_QUESTIONS} 题</h2>
          <p className="mb-5">歇一歇，记过的东西睡一觉更牢。明天早上 6 点从这里接着爬。</p>
          <ButtonLink to="/home">回主页</ButtonLink>
        </Panel>
      </Below>
    );
  }
  return (
    <Below>
      <Panel>
        <h2 className="mb-2 text-xl">试玩到这里</h2>
        <p className="mb-5">
          你爬到了第 {run.floor} 层。注册后从这里接着爬，学过的词、金币和等级都留着。
        </p>
        <AccountForm
          fresh
          submit="接着爬"
          send={(json) => ask(api.auth.claim.$post({ json }))}
          onDone={(after) => {
            setMe(after);
            void revalidate();
          }}
        />
      </Panel>
    </Below>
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

// The words that went wrong, each once, with what they mean.
function missedIn(answers: RunDetail["answers"]) {
  const missed = new Map<string, string>();
  for (const item of answers) {
    if (item.correct) continue;
    if (item.type === "context") {
      missed.set(item.words[0]?.text ?? "", item.content.meaning);
      continue;
    }
    const filled = item.given.type === "cloze" ? item.given.words : [];
    const right = item.type === "cloze" ? markedWords(item.content.text) : [];
    for (const { text, meaning } of item.words) {
      const blank = right.findIndex((word) => word.toLowerCase() === text.toLowerCase());
      if (blank >= 0 && filled[blank] === right[blank]) continue;
      if (!missed.has(text)) missed.set(text, sensesOf(meaning)[0] ?? "");
    }
  }
  return [...missed];
}

function Ending({ run }: { run: RunView }) {
  const navigate = useNavigate();
  const { revalidate, state } = useRevalidator();
  const [detail, setDetail] = useState<RunDetail | null>(null);
  const [me, setHere] = useState<Me | null>(null);
  const daily = run.day !== null;
  useEffect(() => {
    async function load() {
      try {
        const [all, now] = await Promise.all([
          ask(api.runs[":id"].$get({ param: { id: String(run.id) } })),
          refreshMe(),
        ]);
        setDetail(all);
        setHere(now);
      } catch {
        // The history has it later.
      }
    }
    void load();
  }, [run.id]);
  const missed = detail ? missedIn(detail.answers) : [];

  return (
    <Below>
      <Panel className="grid justify-items-center gap-3 text-center">
        <p className="text-soft">{daily ? "今天的挑战到这里" : "这一局到这里"}</p>
        <p className="text-3xl">第 {run.floor} 层</p>
        {run.record && (
          <p className="flex items-center gap-[0.5em] text-gold">
            <Icon name="flag" />
            新纪录
          </p>
        )}
        <p className="flex min-h-[1.6em] flex-wrap justify-center gap-x-6">
          <span className="flex items-center gap-[0.4em]">
            <Icon name="gem" />
            {run.exp} 经验
          </span>
          <span className="flex items-center gap-[0.4em]">
            <Icon name="coin" />
            {run.coins} 金币
          </span>
          {detail && (
            <span className="flex items-center gap-[0.4em]">
              <Icon name="check" />
              答对 {detail.run.correct}/{detail.run.answers}
            </span>
          )}
        </p>
      </Panel>
      <div className="grid gap-4 sm:auto-cols-fr sm:grid-flow-col">
        {daily ? (
          <Button size="lg" onClick={() => void navigate("/ranking")}>
            <Icon name="trophy" />
            看排行榜
          </Button>
        ) : (
          <Button size="lg" busy={state === "loading"} onClick={() => void revalidate()}>
            再来一局
          </Button>
        )}
        {me && canAfford(me.levels, me.coins) && (
          <Button size="lg" look="plain" onClick={() => void navigate("/upgrade")}>
            <Icon name="hammer" />
            去强化
          </Button>
        )}
        <Button size="lg" look="plain" onClick={() => void navigate("/home")}>
          回主页
        </Button>
      </div>
      {missed.length > 0 && (
        <Panel>
          <div className="mb-2 flex items-baseline justify-between gap-3">
            <h2 className="text-lg">答错的词</h2>
            <Link to={`/history/${run.id}`} className="linked p-1">
              看每一题
            </Link>
          </div>
          <dl>
            {missed.map(([word, meaning]) => (
              <div
                key={word}
                className="flex items-baseline gap-3 border-t-[length:var(--u)] border-line py-2"
              >
                <dt className="shrink-0 text-lg">
                  <span lang="en">{word}</span>
                  <Say word={word} />
                </dt>
                <dd className="min-w-0 truncate text-soft">{meaning}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-sm text-soft">它们很快会再出现，直到你记住。</p>
        </Panel>
      )}
    </Below>
  );
}
