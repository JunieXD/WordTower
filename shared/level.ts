// From one level to the next takes 100 experience, and 20 more for each level already gained.
export function levelOf(exp: number) {
  let level = 1;
  let left = exp;
  let need = 100;
  while (left >= need) {
    left -= need;
    level++;
    need += 20;
  }
  return { level, exp: left, need };
}

// What each new level brings.
export const LEVEL_COINS = 20;
