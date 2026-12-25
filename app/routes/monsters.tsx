import { type Monster, MONSTERS } from "../../shared/cast.ts";
import { SITE } from "../../shared/site.ts";
import { api, ask } from "../api.ts";
import { PageTitle, Panel } from "../components/ui.tsx";
import { signedIn } from "../session.ts";
import { MONSTER_SHEETS } from "../world/actor.ts";
import { px, Standing } from "../world/figure.tsx";
import { Hall } from "../world/hall.tsx";
import type { Route } from "./+types/monsters.ts";

export const meta: Route.MetaFunction = () => [{ title: `怪物图鉴 - ${SITE}` }];

export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  await signedIn(request);
  return ask(api.monsters.$get());
}

export default function Monsters({ loaderData }: Route.ComponentProps) {
  const met = loaderData.filter(({ beaten }) => beaten !== null).length;
  return (
    <>
      <PageTitle icon="paw" parent="/home">
        怪物图鉴
      </PageTitle>
      <p className="mb-5 text-soft">
        已发现 {met}/{loaderData.length} 种。首次击败每种怪物，可额外获得金币。
      </p>
      <ul className="grid gap-5 sm:grid-cols-2">
        {loaderData.map(({ monster, beaten }) => (
          <li key={monster} className="grid">
            <Entry monster={monster} beaten={beaten} />
          </li>
        ))}
      </ul>
    </>
  );
}

// Of those who only stand there; some reach higher when they attack.
const TALLEST = 94;

function Entry({ monster, beaten }: { monster: Monster; beaten: number | null }) {
  const { name, power, from } = MONSTERS[monster];
  const sheet = MONSTER_SHEETS[monster];
  return (
    <Panel className="flex items-stretch gap-4 p-0!">
      <Hall
        className="w-[calc(84*var(--px))] shrink-0 [--px:var(--px-small)]"
        style={{ minHeight: px(Math.max(66, Math.min(sheet.height, TALLEST) + 14)) }}
      >
        <div className={beaten === null ? "opacity-70 brightness-0" : ""}>
          <Standing sheet={sheet} ground={12} turned style={{ left: "50%" }} />
        </div>
      </Hall>
      <div className="min-w-0 flex-1 py-3 pr-4">
        <h2 className="text-lg leading-snug">{beaten === null ? "未发现" : name}</h2>
        {beaten === null ? (
          <p className="text-sm text-soft">
            {from === null ? "首领，每 5 层出现一次。" : `第 ${from} 层及以上可能出现。`}
          </p>
        ) : (
          <>
            <p className="mb-1 text-sm text-soft">击败 {beaten} 次</p>
            <p className="text-sm">
              {power && <span className="text-gold">{power.name}：</span>}
              {power?.text ?? "没有特殊能力。"}
            </p>
          </>
        )}
      </div>
    </Panel>
  );
}
