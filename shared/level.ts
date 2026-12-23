// From one level to the next takes 100 experience, and 20 more for each level already reached.
export function levelOf(exp: number) {
  let level = 0;
  let left = exp;
  let need = 100;
  while (left >= need) {
    left -= need;
    level++;
    need += 20;
  }
  return { level, exp: left, need };
}
