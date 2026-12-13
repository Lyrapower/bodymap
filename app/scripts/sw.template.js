// RELAE service worker. Only static build assets enter this cache, never records.
const VERSION = "__VERSION__";
const FILES = __FILES__;
const HASHES = __HASHES__;
const SCOPE = self.registration.scope;
const PREFIX = "relae-" + SCOPE + "#";
const CACHE = PREFIX + VERSION;
const INDEX = new URL("index.html", SCOPE).href;
const hasIndex = FILES.some(f => /^assets\/index-.*\.js$/.test(f));
const optional = f => f.startsWith("model/") ||
  (hasIndex && f.endsWith(".js") && !f.startsWith("assets/index-"));
const VIEW = new Map(FILES.filter(optional).map(f => [new URL(f, SCOPE).href, f]));

function asset(file, signal) {
  return new Request(new URL(file, SCOPE), {
    cache: "reload", redirect: "error", integrity: "sha256-" + HASHES[file], signal,
  });
}

// Cache Storage is mutable. Reuse bytes (including across upgrades) only if they
// match this build. A cache read need not be trusted just because the URL matches.
async function verified(hit, file) {
  if (!hit || hit.status !== 200) return false;
  try {
    const hash = await crypto.subtle.digest("SHA-256", await hit.clone().arrayBuffer());
    return btoa(String.fromCharCode(...new Uint8Array(hash))) === HASHES[file];
  } catch { return false; }
}

self.addEventListener("install", event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    // Atomic shell. A failed or stalled renderer download must not strand history.
    await cache.addAll(FILES.filter(f => !optional(f)).map(f => asset(f)));
    const abort = new AbortController();
    const timeout = setTimeout(() => abort.abort(), 10000);
    try {
      await Promise.allSettled([...VIEW.values()].map(async file => {
        const req = asset(file, abort.signal);
        const hit = await caches.match(req, { ignoreVary: true });
        if (await verified(hit, file)) await cache.put(req, hit);
        else await cache.add(req);
      }));
    } finally { clearTimeout(timeout); }
    await self.skipWaiting();
  })());
});

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    // Remove a legacy unscoped cache only if its index belongs to this registration.
    for (const key of await caches.keys()) {
      if (key === CACHE) continue;
      if (key.startsWith(PREFIX) || (/^relae-[a-f0-9]{16}$/.test(key) &&
          await caches.match(INDEX, { cacheName: key, ignoreVary: true }))) await caches.delete(key);
    }
    await self.clients.claim();
  })());
});

// Missing or damaged optional assets can recover without a new worker.
async function viewAsset(file) {
  const cache = await caches.open(CACHE);
  const req = asset(file);
  const hit = await cache.match(req, { ignoreVary: true });
  if (await verified(hit, file)) return hit;
  if (hit) await cache.delete(req, { ignoreVary: true });
  const fresh = await fetch(req);
  if (fresh.status !== 200) return Response.error();
  try { await cache.put(req, fresh.clone()); } catch { /* A full cache need not prevent online rendering. */ }
  return fresh;
}

self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET" || !req.url.startsWith(SCOPE)) return;
  const file = VIEW.get(req.url.split("?")[0]);
  if (file) {
    event.respondWith(viewAsset(file));
  } else if (req.mode === "navigate") {
    // Online: always the latest page. Offline: the page this worker was built with.
    event.respondWith(fetch(req).catch(() => caches.open(CACHE).then(c => c.match(INDEX, { ignoreVary: true }))));
  } else {
    event.respondWith(caches.open(CACHE).then(c => c.match(req, { ignoreSearch: true, ignoreVary: true })).then(hit => hit || fetch(req)));
  }
});
