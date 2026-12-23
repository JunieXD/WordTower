import { useRef, useState } from "react";
import { UPGRADE_COST, UPGRADES, type Upgrade } from "../../shared/battle.ts";
import { SITE } from "../../shared/site.ts";
import { api, ask, messageOf } from "../api.ts";
import { Icon } from "../components/icon.tsx";
import { toast } from "../components/toast.tsx";
import { Button, PageTitle, Panel } from "../components/ui.tsx";
import { currentMe, setMe } from "../session.ts";
import { sound } from "../sound.ts";
import { Knight, type KnightHandle, px } from "../world/figure.tsx";
import { Hall } from "../world/hall.tsx";
import type { Route } from "./+types/upgrade.ts";

export const meta: Route.MetaFunction = () => [{ title: `升级 - ${SITE}` }];

export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  return { me: await currentMe(request) };
}

const STATS = [
  { stat: "hp", field: "maxHp", name: "血量", what: "能多挨几下", unit: "", icon: "heart" },
  {
    stat: "attack",
    field: "attack",
    name: "攻击",
    what: "一题打掉多少血",
    unit: "",
    icon: "sword",
  },
  {
    stat: "crit",
    field: "crit",
    name: "暴击率",
    what: "暴击打两倍的伤害",
    unit: "%",
    icon: "bolt",
  },
] as const;

export default function UpgradePage({ loaderData }: Route.ComponentProps) {
  const [me, setHere] = useState(loaderData.me);
  const [buying, setBuying] = useState<Upgrade | null>(null);
  const [bought, setBought] = useState<{ no: number; text: string } | null>(null);
  const knight = useRef<KnightHandle>(null);

  async function buy({ stat, name, unit }: (typeof STATS)[number]) {
    setBuying(stat);
    try {
      const after = await ask(api.me.upgrade.$post({ json: { stat } }));
      setHere(after);
      setMe(after);
      setBought((last) => ({ no: (last?.no ?? 0) + 1, text: `${name} +${UPGRADES[stat]}${unit}` }));
      sound("coin");
      if (stat !== "hp") knight.current?.act("attack");
    } catch (error) {
      toast(messageOf(error), true);
    } finally {
      setBuying(null);
    }
  }

  return (
    <>
      <PageTitle
        icon="hammer"
        action={
          <p className="flex items-center gap-[0.4em] text-xl text-gold">
            <Icon name="coin" />
            {me.coins}
          </p>
        }
      >
        升级
      </PageTitle>
      <Panel className="p-0!">
        <Hall className="h-[calc(84*var(--px))]">
          <Knight ref={knight} ground={20} style={{ left: "50%" }} />
          {bought && (
            <span
              key={bought.no}
              className="popup edged text-lg text-[#ffd047]"
              style={{ left: "50%", bottom: px(66) }}
            >
              {bought.text}
            </span>
          )}
        </Hall>
        <ul>
          {STATS.map((one) => (
            <li
              key={one.stat}
              className="flex items-center gap-4 border-b-[length:var(--u)] border-line p-4 last:border-b-0 sm:px-5"
            >
              <Icon name={one.icon} className="text-3xl" />
              <div className="min-w-0 flex-1">
                <h2 className="text-lg leading-snug">
                  {one.name} {me[one.field]}
                  {one.unit}
                </h2>
                <p className="text-sm text-soft">{one.what}</p>
              </div>
              <Button
                busy={buying === one.stat}
                disabled={
                  buying !== null ||
                  me.coins < UPGRADE_COST ||
                  (one.stat === "crit" && me.crit >= 100)
                }
                aria-label={`${one.name}加 ${UPGRADES[one.stat]}${one.unit}，${UPGRADE_COST} 金币`}
                onClick={() => void buy(one)}
              >
                <Icon name="coin" />
                {UPGRADE_COST}
              </Button>
            </li>
          ))}
        </ul>
      </Panel>
      <p className="mt-5 text-soft">
        闯塔每过一层都有金币。每日挑战里大家的能力一样，不受升级影响。
      </p>
    </>
  );
}
