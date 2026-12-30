// A fresh visitor and the worker previously requested the same 7 MiB model
// independently. Check actual production responses, not just fetch call counts.
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, extname } from "node:path";
const root = process.env.RELAE_DIST || "dist";
const model = "model/body.glb";
const files = new Map(readdirSync(root, { recursive: true })
  .filter(f => statSync(join(root, f)).isFile())
  .map(f => [f.replaceAll("\\", "/"), readFileSync(join(root, f))]));
const mime = { ".js": "text/javascript", ".css": "text/css", ".html": "text/html", ".json": "application/json", ".glb": "model/gltf-binary" };
const modelBytes = files.get(model).length;
const server = createServer();
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-background-networking"],
});
let transfers, unexpected;
server.on("request", (req, res) => {
  const file = req.url.slice("/bodymap/".length).split("?")[0] || "index.html";
  if (req.method !== "GET" || !req.url.startsWith("/bodymap/") || !files.has(file)) {
    unexpected.push(req.url); return res.writeHead(404).end();
  }
  const data = files.get(file);
  res.setHeader("Content-Type", mime[extname(file)] || "application/octet-stream");
  res.setHeader("Content-Length", data.length);
  res.setHeader("Cache-Control", "no-store");
  if (file !== model) return res.end(data);
  const receipt = { complete: false, bytes: 0 };
  transfers.push(receipt);
  res.on("finish", () => { receipt.complete = true; receipt.bytes = data.length; });
  setTimeout(() => { if (!res.destroyed) res.end(data); }, 700);
});
try {
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const url = "http://127.0.0.1:" + server.address().port + "/bodymap/";
  for (const mode of ["allow", "block", "unsupported", "reject", "throw", "pending"]) {
    transfers = []; unexpected = [];
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 },
      locale: "en-US", reducedMotion: "reduce", serviceWorkers: mode === "block" ? "block" : "allow" });
    try {
      const page = await ctx.newPage();
      await page.addInitScript(mode => {
        if (mode === "unsupported") Object.defineProperty(navigator, "serviceWorker", { value: undefined });
        if (mode === "reject") navigator.serviceWorker.register = () => Promise.reject(Error("synthetic rejection"));
        if (mode === "throw") navigator.serviceWorker.register = () => { throw Error("synthetic throw"); };
        if (mode === "pending") navigator.serviceWorker.register = () => new Promise(() => {});
        if (mode === "block" || mode === "pending") {
          // The page may receive undefined from a blocked registration or a
          // never-settling promise. Both must avoid the 4 s installer wait.
          const register = navigator.serviceWorker.register.bind(navigator.serviceWorker);
          const fetchOriginal = window.fetch.bind(window);
          window.coldProbe = {};
          navigator.serviceWorker.register = (...args) => {
            window.coldProbe.requested = performance.now();
            return register(...args).then(value => {
              window.coldProbe.resolved = performance.now();
              window.coldProbe.hasRegistration = !!value;
              return value;
            }, error => {
              window.coldProbe.resolved = performance.now();
              window.coldProbe.hasRegistration = false;
              throw error;
            });
          };
          window.fetch = (input, init) => {
            const address = new URL(input instanceof Request ? input.url : input, location.href);
            if (address.pathname.endsWith("/model/body.glb")) window.coldProbe.model = performance.now();
            return fetchOriginal(input, init);
          };
        }
      }, mode);
      const errors = []; page.on("pageerror", e => errors.push(e.message));
      await page.goto(url, { waitUntil: "domcontentloaded" });
      await page.waitForSelector('html[data-records="ready"]', { state: "attached", timeout: 8000 });
      // The user can open history before the 3D model has arrived.
      await page.click('[data-t="tab.history"]');
      await page.waitForSelector(".sheet.in");
      await page.keyboard.press("Escape");
      await page.waitForSelector('html[data-ready="1"]', { state: "attached", timeout: 30000 });
      if (mode === "allow") await page.waitForFunction(() => !!navigator.serviceWorker.controller);
      if (mode === "block" || mode === "pending") {
        const probe = await page.evaluate(() => window.coldProbe);
        const from = mode === "block" ? probe.resolved : probe.requested;
        assert.ok(Number.isFinite(from) && Number.isFinite(probe.model), mode + ": missing timing receipt");
        if (mode === "block") assert.equal(probe.hasRegistration, false);
        assert.ok(probe.model - from < 3000, mode + ": waited for nonexistent controller");
      }
      assert.equal(transfers.length, 1, mode + ": duplicate model request");
      assert.deepEqual(transfers, [{ complete: true, bytes: modelBytes }], mode);
      assert.deepEqual(errors, [], mode);
      assert.deepEqual(unexpected, [], mode);
      console.log("PASS cold first visit", JSON.stringify({ mode, modelBytes, transfers }));
    } finally { await ctx.close(); }
  }
} finally { await browser.close(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve)); }
