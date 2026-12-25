// What there is to do every day, and what it brings: enough to be worth coming back for, and more
// for what makes words stay. The same for everyone, so that nobody has to look it up.

export const GOAL_IDS = ["correct", "reviewed", "combo"] as const;
export type Goal = (typeof GOAL_IDS)[number];

export const GOALS: Record<Goal, { text: string; most: number; coins: number }> = {
  correct: { text: "答对 20 题", most: 20, coins: 20 },
  // Words met before, right again.
  reviewed: { text: "复习 10 个单词", most: 10, coins: 30 },
  combo: { text: "连续答对 8 题", most: 8, coins: 20 },
};

// How far someone is with each today.
export type Day = Record<Goal, number>;

// Those that are reached with this answer.
export const reached = (before: Day, after: Day) =>
  GOAL_IDS.filter((goal) => before[goal] < GOALS[goal].most && after[goal] >= GOALS[goal].most);
