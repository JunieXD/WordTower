import { type ReactNode, useEffect, useState } from "react";
import { comboBonus, FAST, REVENGE, UNTIMED } from "../../shared/battle.ts";
import { TRAITS } from "../../shared/cast.ts";
import { timeLeft } from "../../shared/pace.ts";
import type { RunView } from "../../shared/run.ts";
import { Icon } from "../components/icon.tsx";
import type { Clock } from "./clock.ts";

// What a right answer is worth: what being fast still adds, running down, and what else does. Beside
// it, what else can be done.
export function Pace({
  run,
  clock,
  children,
}: {
  run: RunView;
  clock: Clock;
  children: ReactNode;
}) {
  const { limit, revenge, fight } = run;
  const [left, setLeft] = useState(1);
  useEffect(() => {
    const look = () => setLeft(timeLeft(limit, clock.elapsed) ?? 1);
    look();
    const timer = setInterval(look, 200);
    return () => clearInterval(timer);
  }, [limit, clock]);

  const ranger = fight.hero === "ranger";
  const still = ranger && fight.skill;
  const share = still ? 1 : left;
  const combo = Math.round(comboBonus(fight));
  const worth = Math.round(FAST * share * (ranger ? 1 + TRAITS.ranger / 100 : 1));
  const said = still
    ? `计时停止，速答 +${worth}%`
    : limit === null
      ? `生词不计时，伤害 +${UNTIMED}%`
      : left > 0
        ? `速答 +${worth}%`
        : fight.enemy === "worm"
          ? "已超时"
          : "无速答加成";
  return (
    <div className="flex min-h-11 shrink-0 items-center gap-4 sm:min-h-10">
      <div className="min-w-0 flex-1 text-sm leading-none whitespace-nowrap text-soft">
        <p className="flex items-center gap-2.5">
          <Icon name="hourglass" />
          {(limit !== null || still) && (
            <span className="slot h-[calc(2*var(--u))] min-w-0 flex-1">
              <span
                className={`block h-full bg-current ${share > 0.5 ? "text-hp" : share > 0.2 ? "text-gold" : "text-foe"}`}
                style={{ width: `${share * 100}%` }}
              />
            </span>
          )}
          {said}
        </p>
        {(combo > 0 || revenge) && (
          <p className="mt-2 flex gap-3 text-gold">
            {combo > 0 && <span>连对 +{combo}%</span>}
            {revenge && <span>曾答错 +{REVENGE}%</span>}
          </p>
        )}
      </div>
      {children}
    </div>
  );
}
