// Offline: real build, real preview server, real Chromium. Run after `npm run build`:  node e2e/offline.e2e.mjs
// 1. First visit online: the service worker installs, takes control and caches the app and the body model.
// 2. A record is saved, the network is cut, the page is reloaded: the body loads and the record is still there.
// 3. Control case: the same steps with service workers blocked must fail to load offline,
//    so a pass in step 2 is the worker's doing and not the browser's HTTP cache.
// Exits 0 only if every check passes.
import { preview } from "vite";
import { chromium } from "playwright-core";

const launch = {
  executablePath: process.env.CHROMIUM_PATH || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome",
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist", "--disable-background-networking", "--disable-component-update", "--no-first-run", "--disable-sync"],
};
let fails = 0;
const ok = (name, cond, extra = "") => { console.log(`${cond ? "ok  " : "FAIL"} ${name}${extra ? "  " + extra : ""}`); if (!cond) fails++; };
const watchdog = setTimeout(() => { console.log("FAIL watchdog: offline e2e did not finish in 240 s"); process.exit(2); }, 240000);
watchdog.unref();

const server = await preview({ root: new URL("..", import.meta.url).pathname, preview: { port: 4174, strictPort: false, host: "127.0.0.1" }, logLevel: "error" });
const base = server.resolvedUrls.local[0];
const url = base + "?e2e";
const browser = await chromium.launch({ ...launch, timeout: 30000 });
const ready = (page, timeout = 60000) => page.waitForFunction(() => document.documentElement.dataset.ready === "1", null, { timeout }).then(() => true, () => false);

try {
  // --- with the service worker ---
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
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

  // Save one record the way the app does (IndexedDB), so the offline reload has something to keep.
  const before = await page.evaluate(async () => { const s = window.__bodymap.state; await s.add("note"); return s.all.length; });
  ok("a record is saved before going offline", before >= 1, `records: ${before}`);
  await ctx.setOffline(true);
  const offlineFetch = await page.evaluate(() => fetch("https://example.com/", { mode: "no-cors" }).then(() => "reached", () => "blocked"));
  ok("network is really cut", offlineFetch === "blocked", offlineFetch);
  await page.reload();
  ok("offline reload loads the body", await ready(page));
  const after = await page.evaluate(() => window.__bodymap.state.all.length);
  ok("stored records survive the offline reload", after === before, `${before} -> ${after}`);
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
