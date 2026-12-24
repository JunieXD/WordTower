// Put into the page's head as it is (app/root.tsx): what is done while its code is still on the way.
// It is over once the page is up, when app/root.tsx takes `early` away.

// Asks for what the page shows first. app/api.ts takes it from here, as the first of its tries.
const more = {
  "/home": "/api/daily",
  "/library": "/api/libraries",
  "/ranking": `/api/daily${location.search || "?day=today"}`,
  "/history": "/api/runs",
}[location.pathname];
window.early = {};
for (const path of more ? ["/api/me", more] : ["/api/me"]) {
  const late = new AbortController();
  const timer = setTimeout(() => late.abort(), 8000);
  window.early[path] = fetch(path, { signal: late.signal })
    .then(async (reply) => {
      const text = await reply.text();
      if (reply.ok) JSON.parse(text);
      return new Response(text, reply);
    })
    .catch(() => null)
    .finally(() => clearTimeout(timer));
}

// The title screen shows before its buttons work. One that is pressed till then is pressed again
// once they do, and only then: half-way there React would swallow it.
addEventListener(
  "click",
  (event) => {
    const button = window.early && event.target.closest("button");
    if (!button) return;
    window.pressed = button;
    event.stopPropagation();
  },
  true,
);

// Without one of its scripts, lost on the way, the page would stay at its three dots for good. Opens
// it again, three times at most.
let lost = false;
function openAgain() {
  if (lost || !window.early) return;
  lost = true;
  let times = 3;
  try {
    const before = Number(sessionStorage.getItem("opened-again"));
    sessionStorage.setItem("opened-again", String(before + 1));
    times = before;
  } catch {
    // Nothing can be kept here, so nobody would know when to stop.
  }
  setTimeout(
    () => {
      // It has come up all the same.
      if (!window.early) return;
      if (times < 3) {
        location.reload();
      } else {
        document.body.style.padding = "3rem 1.5rem";
        document.body.textContent = "页面没有打开。检查一下网络，再刷新试试。";
      }
    },
    1000 * (times + 1),
  );
}
addEventListener(
  "error",
  ({ target }) => {
    // In Safari what was lost while it was fetched ahead of time says so only there: whatever imports
    // it waits for ever.
    if (target instanceof HTMLScriptElement || target.rel === "modulepreload") openAgain();
  },
  true,
);
addEventListener("unhandledrejection", openAgain);
