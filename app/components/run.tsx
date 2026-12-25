import type { RunSummary } from "../api.ts";
import { Icon } from "./icon.tsx";

export function runTitle({ day, nth }: Pick<RunSummary, "day" | "nth">) {
  if (day === null) return `第 ${nth} 次闯塔`;
  const [, month, date] = day.split("-").map(Number);
  return `${month} 月 ${date} 日的每日挑战`;
}

// What a run came to; `score` once it is known.
export function Gains({
  run: { exp, coins },
  score,
  className = "",
}: {
  run: Pick<RunSummary, "exp" | "coins">;
  score: Pick<RunSummary, "correct" | "answers"> | undefined;
  className?: string;
}) {
  return (
    <p className={`flex flex-wrap gap-x-6 ${className}`}>
      <span className="iconed">
        <Icon name="gem" />
        {exp} 经验
      </span>
      <span className="iconed">
        <Icon name="coin" />
        {coins} 金币
      </span>
      {score && (
        <span className="iconed">
          <Icon name="check" />
          正确 {score.correct}/{score.answers}
        </span>
      )}
    </p>
  );
}

export const dayIn = (iso: string) =>
  new Date(iso).toLocaleDateString("zh-CN", { month: "numeric", day: "numeric" });

export function when(iso: string) {
  return new Date(iso).toLocaleString("zh-CN", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
