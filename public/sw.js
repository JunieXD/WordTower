// The first version of the site kept its pages in a service worker's cache. Browsers that still
// have that worker fetch this one in its place, which empties the caches, removes itself and
// opens the page again from the network.
const PAGES = [
  "/",
  "/login",
  "/home",
  "/library",
  "/upgrade",
  "/leaderboard",
  "/profile",
  "/combat",
];

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.map((name) => caches.delete(name)));
      await self.registration.unregister();
      const open = await self.clients.matchAll({ type: "window" });
      // That version didn't say how long a page may be kept, and Safari still takes it to be good
      // for days: this puts the new one in its place.
      const stale = new Set([...PAGES, ...open.map((page) => page.url)]);
      await Promise.allSettled([...stale].map((url) => fetch(url, { cache: "reload" })));
      await Promise.all(open.map((page) => page.navigate(page.url)));
    })(),
  );
});
