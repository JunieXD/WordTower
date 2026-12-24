// The day of the daily challenge, which starts at six in the morning in Shanghai.
const SHIFT = (8 - 6) * 3_600_000;
const DAY = 86_400_000;

export function dayOf(now: Date) {
  return new Date(now.getTime() + SHIFT).toISOString().slice(0, 10);
}

export function dayStart(now: Date) {
  return new Date(Math.floor((now.getTime() + SHIFT) / DAY) * DAY - SHIFT);
}

export const dayBefore = (now: Date) => new Date(now.getTime() - DAY);

export function nextDayStart(now: Date) {
  return new Date(dayStart(now).getTime() + DAY);
}
