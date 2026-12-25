import { useEffect, useState } from "react";
import { FAST, REVENGE, UNTIMED } from "../../shared/battle.ts";
import { TRAITS } from "../../shared/cast.ts";
import { timeLeft } from "../../shared/pace.ts";
import type { RunView } from "../../shared/run.ts";
import { Icon } from "../components/icon.tsx";
import type { Clock } from "./clock.ts";

// What being fast is still worth, running down between the fight and the question.
export function Pace({ run, clock }: { run: RunView; clock: Clock }) {
  const { limit, fresh, revenge, question, fight } = run;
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
  const worth = Math.round(FAST * share * (ranger ? 1 + TRAITS.ranger / 100 : 1));
  const said = still
    ? `计时停止，速答 +${worth}%`
    : limit === null
      ? `${fresh ? "生词" : "翻译题"}不计时，伤害 +${UNTIMED}%`
      : left > 0
        ? `速答 +${worth}%`
        : fight.enemy === "worm"
          ? "已超时"
          : "无速答加成";
  if (!question) return null;
  return (
    <div className="flex h-8 items-center gap-3 bg-board px-4 text-sm leading-none text-soft sm:px-6 squeezed:h-6">
      <Icon name="hourglass" />
      {(limit !== null || still) && (
        <div className="slot h-[calc(2*var(--u))] min-w-0 flex-1">
          <div
            className={`h-full bg-current ${share > 0.5 ? "text-hp" : share > 0.2 ? "text-gold" : "text-foe"}`}
            style={{ width: `${share * 100}%` }}
          />
        </div>
      )}
      <span className="whitespace-nowrap">{said}</span>
      {revenge && (
        <span className="ml-auto whitespace-nowrap text-gold">曾答错，伤害 +{REVENGE}%</span>
      )}
    </div>
  );
}
