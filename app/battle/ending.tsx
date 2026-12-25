import { useEffect, useState } from "react";
import { Link, useNavigate, useRevalidator } from "react-router";
import { canAfford, REVENGE } from "../../shared/battle.ts";
import { DAILY_QUESTIONS, type Stop } from "../../shared/limits.ts";
import { markedWords } from "../../shared/question.ts";
import type { RunView } from "../../shared/run.ts";
import { type Answered, api, ask, type Me, type RunDetail } from "../api.ts";
import { Icon } from "../components/icon.tsx";
import { Lately } from "../components/lately.tsx";
import { Gains } from "../components/run.tsx";
import { Say } from "../components/say.tsx";
import { Button, ButtonLink, Panel } from "../components/ui.tsx";
import { sensesOf } from "../components/word.tsx";
import { refreshMe } from "../session.ts";
import { Below } from "./below.tsx";

// In the middle of a run, when someone has had all they can for now. It waits for them.
export function Stopped({ run, stop }: { run: RunView; stop: Stop }) {
  if (stop === "day") {
    return (
      <Below>
        <Panel>
          <h2 className="mb-2 text-xl">今天已答满 {DAILY_QUESTIONS} 题</h2>
          <p className="mb-5">适当休息有助于巩固记忆。明天早上 6 点后，可以从当前进度继续。</p>
          <ButtonLink to="/home">返回主页</ButtonLink>
        </Panel>
      </Below>
    );
  }
  return (
    <Below>
      <Panel>
        <h2 className="mb-2 text-xl">试玩题数已用完</h2>
        <p className="mb-5">
          目前位于第 {run.floor} 层。注册后可以从这里继续，已学单词、金币和等级均会保留。
        </p>
        <ButtonLink to="/login?new&next=/combat" size="lg" className="w-full">
          注册并继续
        </ButtonLink>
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
        <p className="text-soft">{daily ? "今日挑战结束" : "本局结束"}</p>
        <p className="text-3xl">第 {run.floor} 层</p>
        {run.record && (
          <p className="iconed text-gold">
            <Icon name="flag" />
            新纪录
          </p>
        )}
        <Gains run={run} score={detail?.run} className="justify-center" />
        {me && <Lately me={me} />}
      </Panel>
      <div className="grid gap-3 sm:auto-cols-fr sm:grid-flow-col sm:gap-4">
        {daily ? (
          <Button size="lg" onClick={() => void navigate("/ranking")}>
            <Icon name="trophy" />
            查看排行榜
          </Button>
        ) : (
          <Button size="lg" busy={state === "loading"} onClick={() => void revalidate()}>
            再次挑战
          </Button>
        )}
        <div className="grid auto-cols-fr grid-flow-col gap-3 sm:contents">
          {me && canAfford(me.levels, me.coins) && (
            <Button size="lg" look="plain" onClick={() => void navigate("/upgrade")}>
              <Icon name="hammer" />
              提升能力
            </Button>
          )}
          <Button size="lg" look="plain" onClick={() => void navigate("/home")}>
            返回主页
          </Button>
        </div>
      </div>
      {missed.length > 0 && (
        <Panel>
          <div className="mb-2 flex items-baseline justify-between gap-3">
            <h2 className="text-lg">答错的单词</h2>
            <Link to={`/history/${run.id}`} className="linked p-1">
              查看全部题目
            </Link>
          </div>
          <dl className="lined">
            {missed.map(([word, meaning]) => (
              <div key={word} className="flex items-baseline gap-3 py-2">
                <dt className="shrink-0 text-lg">
                  <span lang="en">{word}</span>
                  <Say word={word} />
                </dt>
                <dd className="min-w-0 text-soft">{meaning}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-3 text-sm text-soft">
            这些单词会优先安排复习。再次遇到时答对，伤害提高 {REVENGE}%。
          </p>
        </Panel>
      )}
    </Below>
  );
}
