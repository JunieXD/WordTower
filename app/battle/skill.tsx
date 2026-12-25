import { useEffect, useState } from "react";
import { canUseSkill, isSealed, skillCost } from "../../shared/battle.ts";
import { BLESSINGS, HEROES, type Monster, MONSTERS } from "../../shared/cast.ts";
import type { RunView } from "../../shared/run.ts";
import { Actions, Dialog } from "../components/dialog.tsx";
import { Button } from "../components/ui.tsx";
import { keep, kept } from "../kept.ts";
import { KeyHint } from "./stage.tsx";

// The hero's skill, with the right answers it still needs. Pressed too early it says what it does.
// `byLetter`: whether S presses it, which it doesn't where a word is spelled.
export function SkillKey({
  run,
  byLetter,
  busy,
  onUse,
  onAbout,
}: {
  run: RunView;
  byLetter: boolean;
  busy: boolean;
  onUse: () => void;
  onAbout: () => void;
}) {
  const { fight } = run;
  const { skill } = HEROES[fight.hero];
  const cost = skillCost(fight);
  const ready = canUseSkill(fight);
  const state = fight.skill
    ? "生效中"
    : isSealed(fight)
      ? "已封印"
      : `能量 ${Math.min(fight.energy, cost)}/${cost}`;
  return (
    <button
      type="button"
      {...(byLetter && { "data-key": "s" })}
      disabled={busy}
      aria-label={`技能${skill.name}，${ready ? "可以使用" : state}`}
      onClick={ready ? onUse : onAbout}
      className={`key flex h-11 shrink-0 sm:h-10 items-center gap-2.5 px-3.5 leading-none ${ready ? "key-main" : ""}`}
    >
      {byLetter && <KeyHint>S</KeyHint>}
      {skill.name}
      {fight.skill || isSealed(fight) ? (
        <span className="text-sm opacity-70">{state}</span>
      ) : (
        <span aria-hidden className="flex gap-(--u)">
          {Array.from({ length: cost }, (_, i) => (
            <i
              key={i}
              className={`size-[calc(2*var(--u))] ${i < fight.energy ? "bg-current" : "bg-current opacity-25"}`}
            />
          ))}
        </span>
      )}
    </button>
  );
}

// The monsters whose power someone has been told about here.
const MET = "met-monsters";
const metHere = () => kept(MET)?.split(",") ?? [];

// What a monster can do, said beside the first question someone fights it with.
export function News({ enemy }: { enemy: Monster }) {
  const { name, power } = MONSTERS[enemy];
  const [isNew] = useState(() => power !== null && !metHere().includes(enemy));
  useEffect(() => {
    if (isNew) keep(MET, [...metHere(), enemy].join(","));
  }, [isNew, enemy]);
  if (!isNew) return null;
  return (
    <p className="shrink-0 text-sm text-soft">
      <span className="text-gold">
        {name}，{power?.name}：
      </span>
      {power?.text}
    </p>
  );
}

// Who the two are, and what they can do.
export function About({
  run,
  who,
  onClose,
}: {
  run: RunView;
  who: "hero" | "enemy";
  onClose: () => void;
}) {
  const { fight } = run;
  const hero = HEROES[fight.hero];
  const enemy = MONSTERS[fight.enemy];
  return (
    <Dialog title={who === "hero" ? hero.name : enemy.name} onClose={onClose}>
      <dl className="mb-6 grid gap-3">
        {who === "hero" ? (
          <>
            <Point name={`特长：${hero.trait.name}`}>{hero.trait.text}</Point>
            <Point name={`技能：${hero.skill.name}`}>
              {hero.skill.text}每答对 1 题积攒 1 点能量，满 {skillCost(fight)} 点后可以使用。
              {isSealed(fight) && "目前被死灵法师封印，击败它后才能使用。"}
            </Point>
            {fight.blessings.map((id, i) => (
              <Point key={i} name={`祝福：${BLESSINGS[id].name}`}>
                {BLESSINGS[id].text}
              </Point>
            ))}
          </>
        ) : (
          <>
            <Point name={enemy.power ? `能力：${enemy.power.name}` : "能力：无"}>
              {enemy.power?.text ?? "没有特殊能力。"}
            </Point>
            <Point name="攻击力">{run.enemyAttack}，答错时受到相应的伤害。</Point>
          </>
        )}
      </dl>
      <Actions>
        <Button onClick={onClose}>继续答题</Button>
      </Actions>
    </Dialog>
  );
}

function Point({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-gold">{name}</dt>
      <dd>{children}</dd>
    </div>
  );
}
