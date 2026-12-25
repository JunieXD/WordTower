import { useEffect, useState } from "react";
import { Link, useNavigate, useRevalidator } from "react-router";
import { canAfford } from "../../shared/battle.ts";
import { DAILY_QUESTIONS, type Stop } from "../../shared/limits.ts";
import type { RunView } from "../../shared/run.ts";
import { api, ask, type Me, type RunDetail } from "../api.ts";
import { Icon } from "../components/icon.tsx";
import { Lately } from "../components/lately.tsx";
import { Gains } from "../components/run.tsx";
import { Button, ButtonLink, Panel } from "../components/ui.tsx";
import { refreshMe } from "../session.ts";
import { AnswerList } from "./answers.tsx";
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
  const missed = detail?.answers.filter(({ correct }) => !correct) ?? [];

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
        <Panel className="p-0!">
          <div className="flex items-baseline justify-between gap-3 px-4 pt-3 sm:px-5">
            <h2 className="text-lg">答错的题目（{missed.length}）</h2>
            <Link to={`/history/${run.id}`} className="linked p-1">
              查看全部题目
            </Link>
          </div>
          <p className="px-4 pt-1 pb-3 text-sm text-soft sm:px-5">
            点开可以查看原题和解析。这些单词会优先安排复习。
          </p>
          <div className="border-t-[length:var(--u)] border-line">
            <AnswerList answers={missed} end={({ floor }) => `第 ${floor} 层`} />
          </div>
        </Panel>
      )}
    </Below>
  );
}
