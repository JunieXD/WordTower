import { type ReactNode, useEffect, useState } from "react";
import { Link, useNavigate, useRevalidator } from "react-router";
import { canAfford } from "../../shared/battle.ts";
import { DAILY_QUESTIONS, type Stop } from "../../shared/limits.ts";
import { markedWords } from "../../shared/question.ts";
import type { RunView } from "../../shared/run.ts";
import { type Answered, api, ask, type Me, type RunDetail } from "../api.ts";
import { AccountForm } from "../components/account-form.tsx";
import { Icon } from "../components/icon.tsx";
import { Lately } from "../components/lately.tsx";
import { Say } from "../components/say.tsx";
import { Button, ButtonLink, Panel } from "../components/ui.tsx";
import { sensesOf } from "../components/word.tsx";
import { refreshMe, setMe } from "../session.ts";

// What is below the fight when nothing is asked: a run is over, or has to wait.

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
export function Stopped({ run, stop }: { run: RunView; stop: Stop }) {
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

// The words that went wrong, each once, with what they mean.
function missedIn(answers: Answered[]) {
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

type Summary = { detail: RunDetail; me: Me | null };

// What the end of a run shows besides the run, asked for as soon as it has ended: they are still
// reading why then. Undefined till it is there, null when it can't be had; the history has it later.
export function useSummary(endedRun: number | null) {
  const [summary, setSummary] = useState<Summary | null>();
  useEffect(() => {
    if (endedRun === null) return;
    async function load(id: number) {
      try {
        const [detail, me] = await Promise.all([
          ask(api.runs[":id"].$get({ param: { id: String(id) } })),
          refreshMe(),
        ]);
        setSummary({ detail, me });
      } catch {
        setSummary(null);
      }
    }
    void load(endedRun);
  }, [endedRun]);
  return summary;
}

export function Ending({ run, summary }: { run: RunView; summary: Summary | null }) {
  const navigate = useNavigate();
  const { revalidate, state } = useRevalidator();
  const { detail, me } = summary ?? {};
  const daily = run.day !== null;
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
        {me && <Lately me={me} />}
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
