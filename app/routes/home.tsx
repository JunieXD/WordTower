import { useEffect, useState } from "react";
import { Link, useRevalidator } from "react-router";
import { canAfford, heroOf } from "../../shared/battle.ts";
import { HEROES } from "../../shared/cast.ts";
import { dayOf, nextDayStart } from "../../shared/day.ts";
import { api, ask } from "../api.ts";
import { EndRun } from "../battle/leave.tsx";
import { Goals } from "../components/goals.tsx";
import { Icon } from "../components/icon.tsx";
import { Install } from "../components/install.tsx";
import { Lately } from "../components/lately.tsx";
import { toast } from "../components/toast.tsx";
import { ButtonLink, Panel, rowClass, RowText } from "../components/ui.tsx";
import { currentMe } from "../session.ts";
import { Outside } from "../world/outside.tsx";
import type { Route } from "./+types/home.ts";

export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  const [me, daily] = await Promise.all([currentMe(request), ask(api.daily.$get({ query: {} }))]);
  return { me, daily };
}

export default function Home({ loaderData: { me, daily } }: Route.ComponentProps) {
  const { mine, ranking } = daily;
  const guest = me.username === null;
  const hero = HEROES[heroOf(daily.day)].name;
  const [ending, setEnding] = useState(false);
  const { revalidate } = useRevalidator();
  return (
    <div className="grid gap-6">
      <Panel className="p-0!">
        <Outside best={me.bestFloor} hero={me.hero} className="h-[calc(120*var(--px))]">
          <h1 className="edged absolute top-4 left-5">
            {me.bestFloor > 0 ? (
              <>
                最高纪录
                <span className="mt-2 block text-3xl">第 {me.bestFloor} 层</span>
              </>
            ) : (
              <span className="block text-3xl">准备出发</span>
            )}
          </h1>
        </Outside>
        <div className="p-5">
          <ButtonLink to="/combat" size="lg" className="w-full">
            <Icon name="sword" />
            {me.climbing ? `继续闯塔，第 ${me.climbing.floor} 层` : "开始闯塔"}
          </ButtonLink>
          {me.climbing && (
            <button
              type="button"
              onClick={() => setEnding(true)}
              className="linked mx-auto mt-1 block min-h-11 px-3 text-sm"
            >
              结束本局
            </button>
          )}
          {me.climbing && ending && (
            <EndRun
              run={me.climbing}
              onEnded={({ floor }) => {
                setEnding(false);
                toast(`本局已结束，到达第 ${floor} 层`);
                void revalidate();
              }}
              onClose={() => setEnding(false)}
            />
          )}
          <div className="mt-4 empty:hidden">
            <Lately me={me} />
          </div>
          {guest ? (
            <p className="mt-4 text-soft">
              {me.left > 0 ? `试玩还可作答 ${me.left} 题，` : "试玩题数已用完，"}
              <Link to="/login?new" className="linked p-1">
                注册
              </Link>
              后可以继续，现有进度会保留。
            </p>
          ) : (
            me.left <= 50 && (
              <p className="mt-4 text-soft">
                {me.left > 0
                  ? `今天还可作答 ${me.left} 题。`
                  : "今天的题数已用完，明天早上 6 点后可以继续。"}
              </p>
            )
          )}
        </div>
      </Panel>

      <Goals me={me} />

      <Panel>
        <div className="flex flex-wrap items-center justify-between gap-x-4">
          <h2 className="iconed text-lg">
            <Icon name="sun" />
            每日挑战
          </h2>
          <Countdown day={daily.day} />
        </div>
        <p className="mt-2 mb-4 text-soft">
          {guest && "注册后即可参加。"}
          {mine
            ? `${mine.ended ? "今日到达" : "当前位于"}第 ${mine.floor} 层，排名第 ${mine.rank}。`
            : ranking.length > 0
              ? `今日角色：${hero}。所有人的题目相同，已有 ${ranking.length}${ranking.length === 20 ? " 余" : ""} 人上榜。`
              : `今日角色：${hero}。所有人的题目相同，目前无人上榜。`}
        </p>
        <div className="flex flex-wrap gap-4">
          {guest ? (
            <ButtonLink to="/login?new">注册</ButtonLink>
          ) : (
            !mine?.ended && (
              <ButtonLink to="/combat/daily">{mine ? "继续挑战" : "开始挑战"}</ButtonLink>
            )
          )}
          <ButtonLink to="/ranking" look="plain">
            排行榜
          </ButtonLink>
        </div>
      </Panel>

      <Panel className="lined p-0!">
        <Link to="/words" className={rowClass}>
          <RowText icon="book" value={me.learned}>
            已学单词
          </RowText>
        </Link>
        <Link to="/words?only=due" className={rowClass}>
          <RowText icon="hourglass" value={me.due}>
            待复习单词
          </RowText>
        </Link>
        <Link to="/history?view=wrong" className={rowClass}>
          <RowText icon="pencil">错题</RowText>
        </Link>
        <Link to="/upgrade" className={rowClass}>
          <RowText icon="coin" value={me.coins}>
            金币
            {canAfford(me.levels, me.coins) && (
              <span className="ml-3 text-sm text-gold">可以强化</span>
            )}
          </RowText>
        </Link>
        <Link to="/monsters" className={rowClass}>
          <RowText icon="paw">怪物图鉴</RowText>
        </Link>
        <Link to="/guide" className={rowClass}>
          <RowText icon="scroll">玩法说明</RowText>
        </Link>
        {me.learned === 0 && (
          <p className="p-5 text-soft">答错的单词会很快再次出现，答对的单词会间隔数天后复习。</p>
        )}
      </Panel>
      <Install />
    </div>
  );
}

// To the next challenge, at six in the morning; then it shows that one.
function Countdown({ day }: { day: string }) {
  const { revalidate } = useRevalidator();
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  const today = dayOf(now);
  useEffect(() => {
    if (today !== day) void revalidate();
  }, [today, day, revalidate]);
  const left = Math.floor((nextDayStart(now).getTime() - now.getTime()) / 1000);
  const parts = [Math.floor(left / 3600), Math.floor(left / 60) % 60, left % 60];
  return (
    <span className="text-sm text-soft">
      {parts.map((n) => String(n).padStart(2, "0")).join(":")} 后更新
    </span>
  );
}
