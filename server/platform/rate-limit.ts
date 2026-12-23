import { AppError } from "./errors.ts";

// Fixed-window counters in this process, keyed by strings such as "login:1.2.3.4". Restarts
// forget them, which is fine for abuse limits.
const windows = new Map<string, { count: number; resetAt: number }>();
const PRUNE_AT = 10_000;

export function rateLimit(key: string, limit: number, windowMs: number) {
  const now = Date.now();
  if (windows.size > PRUNE_AT) {
    for (const [k, w] of windows) if (w.resetAt <= now) windows.delete(k);
  }
  let window = windows.get(key);
  if (!window || window.resetAt <= now) {
    window = { count: 0, resetAt: now + windowMs };
    windows.set(key, window);
  }
  if (window.count >= limit) {
    const retryAfter = Math.ceil((window.resetAt - now) / 1000);
    const wait = retryAfter > 90 ? `${Math.ceil(retryAfter / 60)} 分钟` : `${retryAfter} 秒`;
    throw new AppError(429, "rate_limited", `操作太频繁了，请 ${wait}后再试`, { retryAfter });
  }
  window.count++;
}
