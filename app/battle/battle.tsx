import { useEffect, useRef, useState } from "react";
import { Link, useRevalidator } from "react-router";
import { HEROES } from "../../shared/cast.ts";
import type { AnswerResult, RunView } from "../../shared/run.ts";
import type { Answer } from "../../shared/schemas.ts";
import { api, ApiError, ask, messageOf } from "../api.ts";
import { InQuestion, LookBack, LookingUp } from "../components/hold.ts";
import { Icon } from "../components/icon.tsx";
import { toast } from "../components/toast.tsx";
import { Button } from "../components/ui.tsx";
import { soundIsOn, turnSound } from "../sound.ts";
import { MONSTER_SHEETS } from "../world/actor.ts";
import { Before } from "./before.tsx";
import { Clock } from "./clock.ts";
import { Ending, Stopped, useSummary } from "./ending.tsx";
import { useKeys, useSettled } from "./keys.ts";
import { Leave } from "./leave.tsx";
import { Pace } from "./pace.tsx";
import { QuestionView } from "./questions.tsx";
import { Rate } from "./rate.tsx";
import { Rest } from "./rest.tsx";
import { Scene, type SceneHandle } from "./scene.tsx";
import { Sheet } from "./sheet.tsx";
import { About, News, SkillKey } from "./skill.tsx";

// Reasons for an answer to be refused after which the run is somewhere else than here: answered on
// another device, past six in the morning, or a limit reached. It goes on from where it is now.
const MOVED_ON = ["question_changed", "day_over", "trial_over", "day_full"];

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
  // Since the question came.
  const [clock] = useState(() => new Clock());
  const [about, setAbout] = useState<"hero" | "enemy" | null>(null);
  // On the way out, or back at a question before this one.
  const [aside, setAside] = useState<"leave" | "before" | null>(null);
  const [moving, setMoving] = useState(false);
  // They have ended it: what is still on its way from before that has nothing to say any more.
  const finished = useRef(false);
  const { revalidate } = useRevalidator();

  useEffect(() => {
    scene.current?.enter();
    clock.restart();
    const away = () => clock.hold("away", document.hidden);
    document.addEventListener("visibilitychange", away);
    return () => document.removeEventListener("visibilitychange", away);
  }, [clock]);
  const lookingUp = (on: boolean) => clock.hold("word", on);
  const resting = run.fight.offer !== null && !run.stop;
  useEffect(() => clock.hold("rest", resting), [clock, resting]);
  useEffect(() => clock.hold("about", about !== null), [clock, about]);
  useEffect(() => clock.hold("aside", aside !== null), [clock, aside]);

  useKeys(next);
  const settled = useSettled(result, next);

  async function movedOn() {
    toast("本局已在其他设备上继续，现已同步到最新进度");
    await revalidate();
  }

  // What a skill or a rest has come to. The question stays as it is, with its options where they are.
  async function change(after: RunView, name?: string) {
    if (finished.current) return;
    if (after.ended) {
      finish(after);
      return;
    }
    if (after.questionNo !== run.questionNo) {
      await movedOn();
      return;
    }
    setRun({ ...after, question: run.question });
    scene.current?.change(after, name);
  }

  async function answer(given: Answer) {
    if (sending || moving || result) return;
    setSending(true);
    const ms = Math.round(clock.elapsed);
    clock.hold("answered", true);
    try {
      const reply = await ask(
        api.runs[":id"].answers.$post({
          param: { id: String(run.id) },
          json: {
            no: run.questionNo,
            answer: given,
            ms,
          },
        }),
      );
      if (finished.current) return;
      if (reply.run.questionNo !== run.questionNo + 1) {
        await movedOn();
        return;
      }
      setResult(reply);
      scene.current?.play(reply.events);
      // The next one, on its way before it is needed.
      new Image().src = MONSTER_SHEETS[reply.run.fight.enemy].src;
    } catch (error) {
      if (finished.current) return;
      clock.hold("answered", false);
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
    if (climb) {
      scene.current?.climb(climb);
    }
    setRun(result.run);
    setResult(null);
    clock.hold("answered", false);
    clock.restart();
  }

  async function useSkill() {
    setMoving(true);
    try {
      const after = await ask(
        api.runs[":id"].skill.$post({
          param: { id: String(run.id) },
          json: { no: run.questionNo },
        }),
      );
      await change(after, HEROES[after.fight.hero].skill.name);
    } catch (error) {
      if (!finished.current) toast(messageOf(error), "bad");
    } finally {
      setMoving(false);
    }
  }

  // They have ended it, here or on another device: it shows what the run came to as soon as that is
  // known.
  function finish(last: RunView) {
    finished.current = true;
    setAside(null);
    setResult(null);
    setRun({ ...last, question: run.question });
    setOver(true);
  }

  const isOver = run.ended || result?.run.ended === true;
  const summary = useSummary(isOver ? run.id : null);
  const { question, stop } = run;
  function below() {
    // All at once, or what comes later would move what they are about to press.
    if (over && summary !== undefined) {
      return <Ending run={result?.run ?? run} summary={summary} />;
    }
    if (stop) return <Stopped run={run} stop={stop} />;
    if (resting) {
      return <Rest run={run} onChange={change} />;
    }
    if (!question) return null;
    return (
      <InQuestion value={question.id}>
        <QuestionView
          key={run.questionNo}
          question={question}
          busy={sending || moving || run.ended}
          result={result}
          hint={run.hint}
          onAnswer={(given) => void answer(given)}
          pace={
            <>
              <News enemy={run.fight.enemy} />
              <Pace run={run} clock={clock}>
                <SkillKey
                  run={run}
                  byLetter={question.type !== "spelling"}
                  busy={moving || sending || result !== null}
                  onUse={() => void useSkill()}
                  onAbout={() => setAbout("hero")}
                />
              </Pace>
            </>
          }
          sheet={
            result && (
              <Sheet result={result} aside={<Rate questionId={question.id} />}>
                <Button
                  ref={next}
                  size="lg"
                  aria-disabled={!settled}
                  busy={over}
                  className={`flex-1 sm:max-w-60 ${settled || result.correct ? "" : "opacity-60"}`}
                  onClick={goOn}
                >
                  {result.run.ended ? "查看结算" : "继续"}
                  <Icon name="next" />
                </Button>
              </Sheet>
            )
          }
        />
      </InQuestion>
    );
  }
  return (
    <main className="fight flex h-[calc(100*var(--vh))] flex-col">
      <div className="relative z-10 shrink-0 shadow-[0_var(--u)_var(--stone),0_calc(2*var(--u))_var(--edge)]">
        <Scene ref={scene} start={entered} about={setAbout}>
          {isOver || stop ? (
            <Link to="/home" aria-label="返回主页" className={cornerClass}>
              <Icon name="back" />
            </Link>
          ) : (
            <button
              type="button"
              aria-label="离开战斗"
              onClick={() => setAside("leave")}
              className={cornerClass}
            >
              <Icon name="back" />
            </button>
          )}
          <SoundKey />
        </Scene>
      </div>
      <LookingUp value={lookingUp}>
        <LookBack value={run.questionNo > 1 ? () => setAside("before") : null}>{below()}</LookBack>
        {aside === "before" && (
          <Before runId={run.id} last={run.questionNo - 1} onClose={() => setAside(null)} />
        )}
      </LookingUp>
      {about && <About run={run} who={about} onClose={() => setAbout(null)} />}
      {aside === "leave" && <Leave run={run} onEnded={finish} onClose={() => setAside(null)} />}
    </main>
  );
}

// In the lower corners of the scene.
const cornerClass = "key grid size-11 place-items-center sm:size-10";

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
      className={cornerClass}
    >
      <Icon name={on ? "sound" : "muted"} />
    </button>
  );
}
