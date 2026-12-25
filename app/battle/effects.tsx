import { FIRST_COINS } from "../../shared/battle.ts";
import { type Hero, HEROES } from "../../shared/cast.ts";
import { GOALS } from "../../shared/goals.ts";
import type { BattleEvent, Bonus } from "../../shared/schemas.ts";

const WHY: Record<Exclude<Bonus["why"], "trait">, string> = {
  fast: "速答",
  untimed: "不计时",
  combo: "连对",
  hard: "难题",
  revenge: "雪耻",
  blade: "锋刃",
};
const HARMS = { poison: "中毒", fireball: "火球", shadow: "暗影" };

function sentence(event: BattleEvent, hero: Hero) {
  switch (event.type) {
    case "strike": {
      const reasons = [
        ...(event.skill ? [HEROES[hero].skill.name] : []),
        ...(event.crit ? ["暴击"] : []),
        ...event.bonuses.map(
          ({ why, percent }) =>
            `${why === "trait" ? HEROES[hero].trait.name : WHY[why]} +${percent}%`,
        ),
      ];
      return `造成 ${event.damage} 点伤害${reasons.length > 0 ? `（${reasons.join("，")}）` : ""}。`;
    }
    case "enemy_rises":
      return "怪物复活。";
    case "enemy_heals":
      return `怪物恢复 ${event.amount} 点生命值。`;
    case "enemy_falls":
      return `击败怪物，获得 ${event.coins} 金币${event.first ? `（含首次击败奖励 ${FIRST_COINS}）` : ""}${event.back > 0 ? `，并取回被偷的 ${event.back} 金币` : ""}。`;
    case "hurt": {
      const reasons = [
        ...(event.guarded ? [`${HEROES.knight.skill.name}生效`] : []),
        ...(event.fresh ? ["生词减半"] : []),
      ];
      return `受到 ${event.damage} 点伤害${reasons.length > 0 ? `（${reasons.join("，")}）` : ""}。`;
    }
    case "harm":
      return `${HARMS[event.by]}造成 ${event.damage} 点伤害。`;
    case "poisoned":
      return "你已中毒。";
    case "stolen":
      return `被偷走 ${event.taken} 金币，击败怪物后归还。`;
    case "heal":
      return `恢复 ${event.amount} 点生命值。`;
    case "goal":
      return `完成每日目标“${GOALS[event.goal].text}”，获得 ${event.coins} 金币。`;
    case "climb":
    case "fall":
    case "level_up":
      return "";
  }
}

// What an answer did in the fight, in words, for whoever wants to know why.
export function Effects({ events, hero }: { events: BattleEvent[]; hero: Hero }) {
  return (
    <p className="mt-2 text-sm text-soft">
      {events.map((event) => sentence(event, hero)).join("")}
    </p>
  );
}
