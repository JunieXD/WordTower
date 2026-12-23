import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useRevalidator } from "react-router";
import { markedWords } from "../../shared/question.ts";
import type { AnswerResult, RunView } from "../../shared/run.ts";
import type { Answer, BattleEvent } from "../../shared/schemas.ts";
import { api, ApiError, ask, messageOf, type RunDetail } from "../api.ts";
import { Icon } from "../components/icon.tsx";
import { toast } from "../components/toast.tsx";
import { Button, Panel } from "../components/ui.tsx";
import { soundIsOn, turnSound } from "../sound.ts";
import { type Comment, QuestionView, Sheet } from "./questions.tsx";
import { Rate } from "./rate.tsx";
import { Scene, type SceneHandle } from "./scene.tsx";

// A run from the question it was entered at to its end: asks, shows what each answer did and why,
// and goes on. The next question comes with the answer to the last, so going on never waits.
// `best` is the highest floor before.
export function Battle({ entered, best }: { entered: RunView; best: number }) {
  const [run, setRun] = useState(entered);
  const [result, setResult] = useState<AnswerResult | null>(null);
  // What the model had to say, and about which answer.
  const [comment, setComment] = useState<{ no: number; said: Comment } | null>(null);
  const [sending, setSending] = useState(false);
  const [over, setOver] = useState(false);
  const scene = useRef<SceneHandle>(null);
  const next = useRef<HTMLButtonElement>(null);
  const { revalidate } = useRevalidator();
  const daily = run.day !== null;

  useEffect(() => {
    scene.current?.enter();
  }, []);

  // The option that was chosen can't be pressed any more, so the keyboard goes to what comes next.
  useEffect(() => {
    if (result) next.current?.focus({ preventScroll: true });
  }, [result]);

  async function comments(no: number) {
    let said: Comment = null;
    try {
      const param = { id: String(run.id) };
      said = await ask(api.runs[":id"].comment.$post({ param, json: { no } }));
    } catch {
      // Then the marks have to do.
    }
    // Those on an answer before may be late.
    setComment((last) => (last && last.no > no ? last : { no, said }));
  }

  async function answer(given: Answer) {
    if (sending || result) return;
    setSending(true);
    try {
      const reply = await ask(
        api.runs[":id"].answers.$post({
          param: { id: String(run.id) },
          json: { no: run.questionNo, answer: given },
        }),
      );
      if (reply.run.questionNo !== run.questionNo + 1) {
        toast("这一局在别处已经往前走了，从那里接着来");
        await revalidate();
        return;
      }
      setResult(reply);
      scene.current?.play(reply.events);
      if (reply.given.type === "translation" && reply.given.fault === undefined) {
        void comments(reply.no);
      }
    } catch (error) {
      toast(messageOf(error), true);
      // Answered on another device, or past six in the morning: goes on from where it is now.
      if (error instanceof ApiError && ["question_changed", "day_over"].includes(error.code)) {
        await revalidate();
      }
    } finally {
      setSending(false);
    }
  }

  function goOn() {
    if (!result) return;
    if (result.run.ended) {
      setOver(true);
      return;
    }
    const climb = result.events.find(
      (event): event is Extract<BattleEvent, { type: "climb" }> => event.type === "climb",
    );
    if (climb) scene.current?.climb(climb);
    setRun(result.run);
    setResult(null);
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
      } else if (event.key === "Enter" && next.current && next.current !== target) {
        event.preventDefault();
        next.current.click();
      }
    }
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);

  const { question } = run;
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
      {over || !question ? (
        <Ending run={result?.run ?? run} best={best} />
      ) : (
        <QuestionView
          key={run.questionNo}
          question={question}
          busy={sending}
          result={result}
          onAnswer={(given) => void answer(given)}
          sheet={
            result && (
              <Sheet result={result} comment={comment?.no === result.no ? comment.said : undefined}>
                <Rate key={question.id} questionId={question.id} />
                <Button ref={next} size="lg" className="flex-1 sm:max-w-60" onClick={goOn}>
                  {result.run.ended ? "看结算" : "继续"}
                  <Icon name="next" />
                </Button>
              </Sheet>
            )
          }
        />
      )}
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
      if (!missed.has(text)) missed.set(text, meaning.split("\n")[0] ?? "");
    }
  }
  return [...missed];
}

function Ending({ run, best }: { run: RunView; best: number }) {
  const navigate = useNavigate();
  const { revalidate, state } = useRevalidator();
  const [detail, setDetail] = useState<RunDetail | null>(null);
  const daily = run.day !== null;
  useEffect(() => {
    async function load() {
      try {
        setDetail(await ask(api.runs[":id"].$get({ param: { id: String(run.id) } })));
      } catch {
        // The history has it later.
      }
    }
    void load();
  }, [run.id]);
  const missed = detail ? missedIn(detail.answers) : [];

  return (
    <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
      <div className="rise mx-auto grid max-w-3xl gap-6 px-4 pt-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] sm:px-6">
        <Panel className="grid justify-items-center gap-3 text-center">
          <p className="text-soft">{daily ? "今天的挑战到这里" : "这一局到这里"}</p>
          <p className="text-3xl">第 {run.floor} 层</p>
          {!daily && run.floor > best && (
            <p className="flex items-center gap-[0.5em] text-gold">
              <Icon name="flag" />
              新纪录
            </p>
          )}
          <p className="flex min-h-[1.6em] flex-wrap justify-center gap-x-6">
            {!daily && (
              <>
                <span className="flex items-center gap-[0.4em]">
                  <Icon name="gem" />
                  {run.exp} 经验
                </span>
                <span className="flex items-center gap-[0.4em]">
                  <Icon name="coin" />
                  {run.coins} 金币
                </span>
              </>
            )}
            {detail && (
              <span className="flex items-center gap-[0.4em]">
                <Icon name="check" />
                答对 {detail.run.correct}/{detail.run.answers}
              </span>
            )}
          </p>
        </Panel>
        <div className="grid gap-4 sm:grid-cols-2">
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
                  <dt lang="en" className="shrink-0 text-lg">
                    {word}
                  </dt>
                  <dd className="min-w-0 truncate text-soft">{meaning}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-sm text-soft">它们很快会再出现，直到你记住。</p>
          </Panel>
        )}
      </div>
    </div>
  );
}
