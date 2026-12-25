import { useRef, useState } from "react";
import { costOf, fighterOf, STRENGTHS, type Upgrade } from "../../shared/battle.ts";
import { type Hero, HERO_IDS, HEROES } from "../../shared/cast.ts";
import { SITE } from "../../shared/site.ts";
import { api, ask, type Me, messageOf } from "../api.ts";
import { useConfirm } from "../components/dialog.tsx";
import { Icon } from "../components/icon.tsx";
import { toast } from "../components/toast.tsx";
import { Button, PageTitle, Panel } from "../components/ui.tsx";
import { currentMe, setMe } from "../session.ts";
import { sound } from "../sound.ts";
import { HERO_SHEETS } from "../world/actor.ts";
import { px, Standing, type StandingHandle } from "../world/figure.tsx";
import { Hall } from "../world/hall.tsx";
import type { Route } from "./+types/upgrade.ts";

export const meta: Route.MetaFunction = () => [{ title: `角色 - ${SITE}` }];

export async function clientLoader({ request }: Route.ClientLoaderArgs) {
  return { me: await currentMe(request) };
}

const STATS = [
  { stat: "hp", field: "maxHp", name: "生命值", what: "能够承受的伤害", unit: "", icon: "heart" },
  {
    stat: "attack",
    field: "attack",
    name: "攻击力",
    what: "每答对一题的基础伤害",
    unit: "",
    icon: "sword",
  },
  {
    stat: "crit",
    field: "crit",
    name: "暴击率",
    what: "暴击时伤害加倍",
    unit: "%",
    icon: "bolt",
  },
] as const;

export default function HeroPage({ loaderData }: Route.ComponentProps) {
  const [me, setHere] = useState(loaderData.me);
  // The one being looked at.
  const [shown, setShown] = useState<Hero>(me.hero);
  const [busy, setBusy] = useState<Upgrade | "hero" | null>(null);
  const [bought, setBought] = useState<{ no: number; text: string } | null>(null);
  const figure = useRef<StandingHandle>(null);
  const { confirm, asking } = useConfirm();

  async function buy(what: Upgrade | "hero", request: () => Promise<Me>, text: string) {
    setBusy(what);
    try {
      const after = await request();
      setHere(after);
      setMe(after);
      setBought((last) => ({ no: (last?.no ?? 0) + 1, text }));
      sound(what === "hero" ? "level" : "coin");
      if (what !== "hp") figure.current?.act("attack");
    } catch (error) {
      toast(messageOf(error), "bad");
    } finally {
      setBusy(null);
    }
  }

  const { name, price, trait, skill } = HEROES[shown];
  const has = me.heroes.includes(shown);
  async function choose() {
    if (!has) {
      const yes = await confirm({
        title: `解锁“${name}”？`,
        text: `将花费 ${price} 金币，解锁后永久可用。`,
        yes: "解锁",
      });
      if (!yes) return;
    }
    await buy(
      "hero",
      () => ask(api.me.hero.$put({ json: { hero: shown } })),
      has ? "已选用" : "已解锁",
    );
  }

  const fighter = fighterOf(me.levels);
  return (
    <>
      <PageTitle
        icon="helmet"
        action={
          <p className="iconed text-xl text-gold">
            <Icon name="coin" />
            {me.coins}
          </p>
        }
      >
        角色
      </PageTitle>
      <Panel className="p-0!">
        <Hall className="h-[calc(78*var(--px))] sm:h-[calc(92*var(--px))]">
          <Standing
            key={shown}
            ref={figure}
            sheet={HERO_SHEETS[shown]}
            ground={20}
            style={{ left: "50%" }}
          />
          {bought && (
            <span
              key={bought.no}
              className="popup edged text-lg text-[#ffd047]"
              style={{ left: "50%", bottom: px(62) }}
            >
              {bought.text}
            </span>
          )}
        </Hall>
        <fieldset className="grid grid-cols-3 sm:grid-cols-6">
          <legend className="sr-only">选择角色</legend>
          {HERO_IDS.map((id) => (
            <button
              key={id}
              type="button"
              aria-pressed={id === shown}
              onClick={() => setShown(id)}
              className="tab grid min-h-15 content-center justify-items-center gap-1 leading-none"
            >
              {HEROES[id].name}
              {me.heroes.includes(id) ? (
                <span className={`text-sm ${id === me.hero ? "text-gold" : "text-soft"}`}>
                  {id === me.hero ? "使用中" : "已解锁"}
                </span>
              ) : (
                <span className="flex items-center gap-1 text-sm">
                  <Icon name="coin" />
                  {HEROES[id].price}
                </span>
              )}
            </button>
          ))}
        </fieldset>
        <div className="grid gap-4 p-5">
          <dl className="grid gap-3">
            <div>
              <dt className="text-gold">特长：{trait.name}</dt>
              <dd>{trait.text}</dd>
            </div>
            <div>
              <dt className="text-gold">技能：{skill.name}</dt>
              <dd>
                {skill.text}每答对 {skill.cost} 题可使用一次。
              </dd>
            </div>
          </dl>
          <Button
            size="lg"
            className="w-full"
            busy={busy === "hero"}
            disabled={busy !== null || shown === me.hero || (!has && me.coins < price)}
            onClick={() => void choose()}
          >
            {shown === me.hero ? (
              "使用中"
            ) : has ? (
              "选用"
            ) : (
              <>
                解锁
                <Icon name="coin" />
                {price}
              </>
            )}
          </Button>
          {me.climbing && <p className="text-sm text-soft">更换角色后，从下一局开始生效。</p>}
        </div>
      </Panel>

      <h2 className="mt-8 mb-4 iconed text-lg">
        <Icon name="hammer" />
        能力强化
      </h2>
      <Panel className="p-0!">
        <ul className="lined">
          {STATS.map((one) => {
            const { step, most } = STRENGTHS[one.stat];
            const level = me.levels[one.stat];
            const cost = costOf(level);
            return (
              <li key={one.stat} className="flex items-center gap-4 p-4 sm:px-5">
                <Icon name={one.icon} className="text-3xl" />
                <div className="min-w-0 flex-1">
                  <h3 className="text-lg leading-snug">
                    {one.name} {fighter[one.field]}
                    {one.unit}
                    {level < most && (
                      <span className="ml-2 text-base text-good">
                        +{step}
                        {one.unit}
                      </span>
                    )}
                  </h3>
                  <p className="text-sm text-soft">{one.what}</p>
                </div>
                {level >= most ? (
                  <span className="text-soft">已达上限</span>
                ) : (
                  <Button
                    busy={busy === one.stat}
                    disabled={busy !== null || me.coins < cost}
                    aria-label={`${one.name}提高 ${step}${one.unit}，花费 ${cost} 金币`}
                    onClick={() =>
                      void buy(
                        one.stat,
                        () => ask(api.me.upgrade.$post({ json: { stat: one.stat } })),
                        `${one.name} +${step}${one.unit}`,
                      )
                    }
                  >
                    <Icon name="coin" />
                    {cost}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      </Panel>
      <p className="mt-5 text-soft">
        强化对所有角色生效。每日挑战中所有人的角色和能力相同，不受强化影响。
      </p>
      {asking}
    </>
  );
}
