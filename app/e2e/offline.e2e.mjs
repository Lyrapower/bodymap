// Offline: real build, real preview server, real Chromium. Run after `npm run build`:  node e2e/offline.e2e.mjs
// 1. First visit online: the service worker installs, takes control and caches the app and the body model.
// 2. A record is saved, the network is cut, the page is reloaded: the body loads and the record is still there.
// 3. Control case: the same steps with service workers blocked must fail to load offline,
//    so a pass in step 2 is the worker's doing and not the browser's HTTP cache.
// Exits 0 only if every check passes.
import { preview } from "vite";
import assert from "node:assert/strict";
import { chromium } from "playwright-core";

const launch = {
  executablePath: process.env.CHROMIUM_PATH || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome",
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--disable-background-networking", "--disable-component-update", "--no-first-run", "--disable-sync"],
};
let fails = 0;
const ok = (name, cond, extra = "") => { console.log(`${cond ? "ok  " : "FAIL"} ${name}${extra ? "  " + extra : ""}`); if (!cond) fails++; };
const watchdog = setTimeout(() => { console.log("FAIL watchdog: offline e2e did not finish in 240 s"); process.exit(2); }, 240000);
watchdog.unref();

// A same-origin, uncached endpoint proves that the origin is reachable online
// and is not reached offline. No dependency on an external website.
const probePath = "/__offline_e2e_probe";
let probeHits = 0;
const server = await preview({
  root: new URL("..", import.meta.url).pathname,
  preview: { port: 4174, strictPort: false, host: "127.0.0.1", headers: { "Cache-Control": "no-store" } },
  plugins: [{ name: "offline-e2e-probe", configurePreviewServer(server) {
    server.middlewares.use((req, res, next) => {
      if (req.url !== probePath) return next();
      probeHits++;
      res.writeHead(200, { "Content-Type": "text/plain", "Cache-Control": "no-store" });
      res.end("offline-e2e-origin");
    });
  } }],
  logLevel: "error",
});
const base = server.resolvedUrls.local[0];
const url = base;
const browser = await chromium.launch({ ...launch, timeout: 30000 });
const ready = (page, timeout = 60000) => page.waitForFunction(() => document.documentElement.dataset.ready === "1", null, { timeout }).then(() => true, () => false);

const activity = "RELAE_OFFLINE_SYNTHETIC_41";
const readRecords = page => page.evaluate(() => new Promise((resolve, reject) => {
  const req = indexedDB.open("bodymap", 1);
  req.onerror = () => reject(req.error);
  req.onupgradeneeded = () => { req.transaction.abort(); reject(new Error("records DB is missing")); };
  req.onsuccess = () => {
    const db = req.result;
    const tx = db.transaction("records", "readonly");
    const rows = tx.objectStore("records").getAll();
    tx.oncomplete = () => { db.close(); resolve(rows.result); };
    tx.onerror = tx.onabort = () => { db.close(); reject(tx.error); };
  };
}));
const readExact = async (page, expected) => assert.deepEqual(await readRecords(page), expected);
const probe = page => page.evaluate(path => fetch(path, { cache: "no-store" })
  .then(async r => r.ok ? await r.text() : "http-error", () => "blocked"), probePath);

try {
  // --- with the service worker ---
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "en-US", reducedMotion: "reduce" });
  const page = await ctx.newPage();
  await page.goto(url);
  ok("first visit loads the body", await ready(page));
  const controlled = await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 60000 }).then(() => true, () => false);
  ok("service worker takes control", controlled);
  const cached = await page.evaluate(async () => {
    const keys = await caches.keys();
    const relae = keys.filter((k) => k.startsWith("relae-"));
    if (relae.length !== 1) return { caches: relae.length };
    const reqs = await (await caches.open(relae[0])).keys();
    return { caches: 1, n: reqs.length, glb: reqs.some((r) => r.url.endsWith("/model/body.glb")), index: reqs.some((r) => r.url.endsWith("/index.html")) };
  });
  ok("one cache holds index.html and body.glb", cached.caches === 1 && cached.glb && cached.index, JSON.stringify(cached));

  // Installable: Chromium itself reads the manifest and icons and reports what blocks an install.
  const cdp = await ctx.newCDPSession(page);
  const { url: manifestUrl, errors } = await cdp.send("Page.getAppManifest");
  const { installabilityErrors } = await cdp.send("Page.getInstallabilityErrors");
  // A Playwright context is an incognito profile, which never installs; every other reason is ours.
  const blockers = installabilityErrors.map((e) => e.errorId).filter((id) => id !== "in-incognito");
  ok("the browser can install it", manifestUrl.endsWith("/manifest.webmanifest") && !errors.length && !blockers.length, JSON.stringify({ errors, blockers }));

  // Exercise the visitor's actual save path, without the ?e2e state hook.
  assert.equal(await page.evaluate(() => typeof window.__bodymap), "undefined");
  assert.deepEqual(await readRecords(page), []);
  await page.click("[data-t=quick]");
  await page.click("[data-t=details]");
  await page.fill('[data-t-aria="context.activity"]', activity);
  await page.click(".sheet.in [data-t=save]");
  await page.waitForSelector(".sheet", { state: "detached" });
  const before = await readRecords(page);
  assert.equal(before.length, 2, "initial record and edited revision");
  assert.ok(before.some(r => r.context?.activity === activity));
  ok("visible save persists both IndexedDB revisions", true);
  assert.equal(await probe(page), "offline-e2e-origin");
  assert.equal(probeHits, 1);
  assert.equal(await page.evaluate(async path => !!await caches.match(path), probePath), false);
  await ctx.setOffline(true);
  assert.equal(await page.evaluate(() => navigator.onLine), false);
  assert.equal(await probe(page), "blocked");
  assert.equal(probeHits, 1, "offline probe must not reach origin");
  ok("local origin reachable online, blocked offline", true);
  const response = await page.reload();
  assert.ok(response?.fromServiceWorker(), "offline navigation must come from worker");
  ok("offline reload loads the body", await ready(page));
  await readExact(page, before);
  await page.click('[data-t="tab.history"]');
  await page.click(".sheet.in .card[data-kind=episode]");
  await page.getByText(activity, { exact: true }).waitFor();
  ok("both exact records survive and history displays the saved activity", true);

  // Negative control in this disposable synthetic profile: change only a nested
  // field. A row-count check would pass, but the same exact readback must fail.
  await page.evaluate(activity => new Promise((resolve, reject) => {
    const req = indexedDB.open("bodymap", 1);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      const tx = db.transaction("records", "readwrite");
      const rows = tx.objectStore("records").getAll();
      rows.onsuccess = () => {
        const row = rows.result.find(r => r.context?.activity === activity);
        if (!row) { tx.abort(); return; }
        row.context.activity = "RELAE_SYNTHETIC_SUBSTITUTION";
        tx.objectStore("records").put(row);
      };
      tx.oncomplete = () => { db.close(); resolve(); };
      tx.onerror = tx.onabort = () => { db.close(); reject(tx.error || new Error("mutation failed")); };
    };
  }), activity);
  assert.equal((await readRecords(page)).length, before.length);
  await assert.rejects(() => readExact(page, before), { code: "ERR_ASSERTION" });
  ok("same-count nested-field substitution rejected", true);
  await ctx.close();

  // --- control: service workers blocked ---
  const ctl = await browser.newContext({ viewport: { width: 390, height: 844 }, serviceWorkers: "block" });
  const p2 = await ctl.newPage();
  await p2.goto(url);
  ok("control: first visit loads online", await ready(p2));
  await ctl.setOffline(true);
  const reloaded = await p2.reload().then(() => true, () => false);
  const loaded = reloaded && await ready(p2, 15000);
  ok("control: without the worker the offline reload does not load", !loaded, reloaded ? "page reloaded but body never became ready" : "navigation failed");
  await ctl.close();
} finally {
  await browser.close();
  await new Promise((r) => server.httpServer.close(r));
}
console.log(fails ? `${fails} check(s) failed` : "all offline checks passed");
process.exit(fails ? 1 : 0);
