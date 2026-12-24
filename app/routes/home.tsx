import { useEffect, useState } from "react";
import { Link, useRevalidator } from "react-router";
import { canAfford } from "../../shared/battle.ts";
import { dayOf, nextDayStart } from "../../shared/day.ts";
import { api, ask } from "../api.ts";
import { Icon } from "../components/icon.tsx";
import { Install } from "../components/install.tsx";
import { Lately } from "../components/lately.tsx";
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
  return (
    <div className="grid gap-6">
      <Panel className="p-0!">
        <Outside best={me.bestFloor} className="h-[calc(120*var(--px))]">
          <h1 className="edged absolute top-4 left-5">
            {me.bestFloor > 0 ? (
              <>
                最高爬到
                <span className="mt-2 block text-3xl">第 {me.bestFloor} 层</span>
              </>
            ) : (
              <span className="block text-3xl">塔在等你</span>
            )}
          </h1>
        </Outside>
        <div className="p-5">
          <ButtonLink to="/combat" size="lg" className="w-full">
            <Icon name="sword" />
            {me.climbing ? `继续闯塔，第 ${me.climbing.floor} 层` : "开始闯塔"}
          </ButtonLink>
          <div className="mt-4 empty:hidden">
            <Lately me={me} />
          </div>
          {guest ? (
            <p className="mt-4 text-soft">
              {me.left > 0 ? `不注册还能玩 ${me.left} 题，` : "试玩的题答完了，"}
              <Link to="/profile" className="linked">
                注册
              </Link>
              后接着玩，进度都在。
            </p>
          ) : (
            me.left <= 50 && (
              <p className="mt-4 text-soft">
                {me.left > 0 ? `今天还能答 ${me.left} 题。` : "今天的题答完了，明天早上 6 点再来。"}
              </p>
            )
          )}
        </div>
      </Panel>

      <Panel>
        <div className="flex flex-wrap items-center justify-between gap-x-4">
          <h2 className="iconed text-lg">
            <Icon name="sun" />
            每日挑战
          </h2>
          <Countdown day={daily.day} />
        </div>
        <p className="mt-2 mb-4 text-soft">
          {guest && "注册后就能参加。"}
          {mine
            ? `${mine.ended ? "今天爬到" : "正在"}第 ${mine.floor} 层，排第 ${mine.rank} 名。`
            : ranking.length > 0
              ? `所有人的题都一样，已有 ${ranking.length}${ranking.length === 20 ? " 多" : ""} 人上榜。`
              : "所有人的题都一样，今天还没有人上榜。"}
        </p>
        <div className="flex flex-wrap gap-4">
          {guest ? (
            <ButtonLink to="/profile">去注册</ButtonLink>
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
            学过的词
          </RowText>
        </Link>
        <Link to="/words?only=due" className={rowClass}>
          <RowText icon="hourglass" value={me.due}>
            该复习的词
          </RowText>
        </Link>
        <Link to="/upgrade" className={rowClass}>
          <RowText icon="coin" value={me.coins}>
            金币
            {canAfford(me.levels, me.coins) && (
              <span className="ml-3 text-sm text-gold">够强化了</span>
            )}
          </RowText>
        </Link>
        {me.learned === 0 && (
          <p className="p-5 text-soft">答错的词很快再来，答对的隔几天再考你一次。</p>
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
      {parts.map((n) => String(n).padStart(2, "0")).join(":")} 后换题
    </span>
  );
}
