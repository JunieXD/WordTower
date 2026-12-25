import type { Me } from "../api.ts";

// What someone has done today, and for how many days in a row; nothing for those who are new.
export function Lately({ me: { today, streak } }: { me: Me }) {
  if (streak === 0) return null;
  if (today === 0) return <p>已连续学习 {streak} 天，今天尚未开始。</p>;
  return (
    <p>
      今天已答 {today} 题{streak > 1 && `，连续学习 ${streak} 天`}。
    </p>
  );
}
