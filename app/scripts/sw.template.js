// RELAE service worker, written into dist/ by scripts/make-sw.mjs after `vite build`.
// Precaches the built app and the body model so the page opens with no network after the first visit.
// Records are not touched: they live in IndexedDB and never pass through here.
const VERSION = "__VERSION__";
const CACHE = "relae-" + VERSION;
const FILES = __FILES__; // paths relative to this file's folder (the app's base)

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE)
      .then((cache) => cache.addAll(FILES.map((f) => new Request(f, { cache: "reload" }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith("relae-") && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET" || new URL(req.url).origin !== self.location.origin) return;
  if (req.mode === "navigate") {
    // Online: always the latest page. Offline: the page this worker was built with.
    event.respondWith(fetch(req).catch(() => caches.open(CACHE).then((c) => c.match(new URL("index.html", self.registration.scope).href, { ignoreVary: true }))));
    return;
  }
  // Built assets have content-hashed names and the model is versioned with the worker, so the cached copy is the right one.
  // ignoreVary: servers answer with "Vary: Origin", and a module script request carries an Origin header the precache request did not.
  event.respondWith(caches.open(CACHE).then((c) => c.match(req, { ignoreSearch: true, ignoreVary: true })).then((hit) => hit || fetch(req)));
});
