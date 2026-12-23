import type { RunSummary } from "../api.ts";

export function runTitle({ day, nth }: Pick<RunSummary, "day" | "nth">) {
  if (day === null) return `第 ${nth} 次闯塔`;
  const [, month, date] = day.split("-").map(Number);
  return `${month} 月 ${date} 日的每日挑战`;
}

export function when(iso: string) {
  return new Date(iso).toLocaleString("zh-CN", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
