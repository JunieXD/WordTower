// What the browser keeps for someone, for as long as the tab is open or for good. Some don't let
// pages keep anything; there it is as if they came for the first time.
type Where = "localStorage" | "sessionStorage";

export function kept(key: string, where: Where = "localStorage") {
  try {
    return globalThis[where].getItem(key);
  } catch {
    return null;
  }
}

export function keep(key: string, value: string | null, where: Where = "localStorage") {
  try {
    if (value === null) globalThis[where].removeItem(key);
    else globalThis[where].setItem(key, value);
  } catch {
    // Then only until the page is closed.
  }
}
