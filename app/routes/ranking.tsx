import { Link } from "react-router";
import { heroOf } from "../../shared/battle.ts";
import { SITE } from "../../shared/site.ts";
import { api, ask, type Daily } from "../api.ts";
import { ButtonLink, PageTitle, Panel } from "../components/ui.tsx";
import { isGuest, signedIn } from "../session.ts";
import { HERO_SHEETS } from "../world/actor.ts";
import { px, Standing } from "../world/figure.tsx";
import { Hall } from "../world/hall.tsx";
import type { Route } from "./+types/ranking.ts";

export const meta: Route.MetaFunction = () => [{ title: `排行榜 - ${SITE}` }];

export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  await signedIn(request);
  const day = new URL(request.url).searchParams.get("day") === "yesterday" ? "yesterday" : "today";
  return { which: day, daily: await ask(api.daily.$get({ query: { day } })) };
}

const DAYS = [
  { which: "today", to: "?", name: "今天" },
  { which: "yesterday", to: "?day=yesterday", name: "昨天" },
];

type Entry = Daily["ranking"][number];

// The first three on their blocks: how far from the middle, how high, and in what metal.
const PLACES = [
  { rank: 2, x: -46, height: 16, metal: "#c3c9e2" },
  { rank: 1, x: 0, height: 26, metal: "#ffd047" },
  { rank: 3, x: 46, height: 9, metal: "#d08a4e" },
];

export default function Ranking({ loaderData: { which, daily } }: Route.ComponentProps) {
  const { ranking, mine, day } = daily;
  const [, month, date] = day.split("-").map(Number);
  return (
    <>
      <PageTitle icon="trophy">
        {month} 月 {date} 日排行榜
      </PageTitle>
      <Panel className="p-0!">
        <Hall className="h-[calc(98*var(--px))]">
          {PLACES.map(({ rank, x, height, metal }) => (
            <div key={rank}>
              <div
                className="edged absolute border-[length:var(--px)] border-b-0 border-edge pt-[calc(4*var(--px))] text-center text-base leading-none"
                style={{
                  left: `calc(50% + ${px(x - 23)})`,
                  bottom: px(17),
                  width: px(46),
                  height: px(height),
                  background: `linear-gradient(${metal} 0 ${px(2)}, #5e578f 0)`,
                }}
              >
                {height > 12 && rank}
              </div>
              {rank <= ranking.length && (
                <Standing
                  key={day}
                  sheet={HERO_SHEETS[heroOf(day)]}
                  ground={17 + height}
                  style={{ left: `calc(50% + ${px(x)})` }}
                />
              )}
            </div>
          ))}
        </Hall>
        <nav aria-label="日期" className="grid grid-cols-2">
          {DAYS.map(({ which: other, to, name }) => (
            <Link
              key={other}
              to={to}
              replace
              preventScrollReset
              aria-current={other === which ? "page" : undefined}
              className="tab grid min-h-12 place-items-center"
            >
              {name}
            </Link>
          ))}
        </nav>
        {which === "yesterday" && ranking.length === 0 && (
          <p className="p-5 text-soft">昨天无人参加挑战。</p>
        )}
        {which === "today" && mine === null && (
          <div className="flex flex-wrap items-center justify-between gap-4 border-b-[length:var(--u)] border-line p-5">
            <p>{ranking.length === 0 ? "今天暂无人参加挑战。" : "你今天尚未参加挑战。"}</p>
            {isGuest() ? (
              <ButtonLink to="/login?new&next=/combat/daily">注册并参加</ButtonLink>
            ) : (
              <ButtonLink to="/combat/daily">开始挑战</ButtonLink>
            )}
          </div>
        )}
        <ol className="lined">
          {ranking.map((entry) => (
            <Row key={entry.rank} entry={entry} />
          ))}
          {mine && mine.rank > ranking.length && (
            <>
              <li aria-hidden className="py-1 text-center text-soft">
                ……
              </li>
              <Row entry={mine} />
            </>
          )}
        </ol>
      </Panel>
      <p className="mt-5 text-soft">
        按到达的层数排名；层数相同时，依次比较对当前怪物造成的伤害和所用题数。每天早上 6
        点更新题目和排名。
      </p>
    </>
  );
}

function Row({ entry }: { entry: Entry }) {
  const time = new Date(entry.reachedAt).toLocaleTimeString("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
  });
  const metal = PLACES.find(({ rank }) => rank === entry.rank)?.metal;
  return (
    <li
      aria-current={entry.mine || undefined}
      className={`flex items-center gap-4 px-4 py-3 sm:px-5 ${entry.mine ? "bg-well" : ""}`}
    >
      <span
        className={`grid size-8 shrink-0 place-items-center leading-none ${metal === undefined ? "text-soft" : "text-char shadow-[0_0_0_var(--u)_var(--edge)]"}`}
        style={{ background: metal }}
      >
        {entry.rank}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className="truncate">{entry.name}</span>
          {entry.mine && <span className="text-sm text-link">本人</span>}
        </span>
        <span className="block text-sm text-soft">
          {time} 到达{!entry.ended && "，进行中"}
        </span>
      </span>
      <span className="shrink-0 text-lg">第 {entry.floor} 层</span>
    </li>
  );
}
