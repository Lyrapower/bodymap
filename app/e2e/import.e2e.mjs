// Real file-input and IndexedDB imports with deterministic read/commit faults.
import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { preview } from "vite";
import { chromium, webkit } from "playwright-core";
import { importBackup, assertRecordsEqual, storedRecords } from "./import-backup.mjs";
import ui from "../../core/i18n/ui.json" with { type: "json" };

const out = process.env.IMPORT_EVIDENCE;
if (out) mkdirSync(out, { recursive: true });
const records = Array.from({ length: 1000 }, (_, i) => ({
  schema_version: "1.0", id: `many-${String(i).padStart(6, "0")}-xx`, kind: "episode",
  created_at: "2026-01-01T00:00:00+00:00", started_at: "2026-01-01T00:00:00+00:00", ended_at: null,
  note: `Synthetic import ${i} ` + "n".repeat(2000),
  marks: Array.from({ length: 12 }, (_, k) => ({
    location: { part_id: k % 2 ? "deltoid" : "rectus_femoris", side: "left", depth: "skin", local: [0.5, 0.5, 0.5] },
    shape: "point", intensity: i % 11, note: "m".repeat(500),
  })),
}));
const file = { name: "many.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify({
  format: "bodymap-backup", schema_version: "1.0", exported_at: "2026-01-01T00:00:00+00:00", records,
})) };
const success = `${ui["backup.imported"].zh} 1000`;
const server = await preview({ root: new URL("..", import.meta.url).pathname, preview: { host: "127.0.0.1", port: 0 }, logLevel: "error" });
const browser = process.env.E2E_ENGINE === "webkit" ? await webkit.launch() : await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH || "/opt/pw-browsers/chromium-1194/chrome-linux/chrome",
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--disable-background-networking"],
});

try {
  for (const mode of ["delayed-read", "delayed-commit", "write-failure", "incomplete", "replaced-input", "missing-record", "changed-content"]) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "zh-CN", serviceWorkers: "block", reducedMotion: "reduce" });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    try {
      await page.goto(server.resolvedUrls.local[0] + "?e2e");
      await page.waitForSelector('html[data-ready="1"]', { timeout: 60000 });
      await page.click('[data-t="tab.more"]');
      await page.evaluate(mode => {
        window.importAudit = { mode, started: null, injected: 0 };
        const block = () => new Promise(resolve => {
          window.importAudit.started = performance.now();
          window.releaseImport = resolve;
        });
        const text = File.prototype.text;
        File.prototype.text = async function () {
          if (this.name !== "many.json") return text.call(this);
          if (["delayed-read", "incomplete", "replaced-input"].includes(mode)) await block();
          const source = await text.call(this);
          if (["missing-record", "changed-content"].includes(mode)) {
            const backup = JSON.parse(source);
            if (mode === "missing-record") backup.records.pop();
            else backup.records[999].marks[11].note = "Synthetic altered content";
            return JSON.stringify(backup);
          }
          return source;
        };
        if (mode === "delayed-commit") {
          const event = Object.getOwnPropertyDescriptor(IDBTransaction.prototype, "oncomplete");
          Object.defineProperty(IDBTransaction.prototype, "oncomplete", { ...event, set(callback) {
            event.set.call(this, function (e) {
              if (this.mode !== "readwrite") return callback.call(this, e);
              window.importAudit.injected++;
              block().then(() => callback.call(this, e));
            });
          } });
        }
        if (mode === "write-failure") {
          const add = IDBObjectStore.prototype.add;
          IDBObjectStore.prototype.add = function (...args) {
            const request = add.apply(this, args);
            if (args[0].id.startsWith("many-") && ++window.importAudit.injected === 40) this.transaction.abort();
            return request;
          };
        }
      }, mode);
      if (["write-failure", "incomplete", "replaced-input"].includes(mode)) {
        // A prior success notification cannot acknowledge the current file.
        await page.evaluate(success => {
          const stale = document.createElement("div");
          stale.className = "toast";
          stale.textContent = success;
          document.getElementById("app").append(stale);
        }, success);
      }

      // Negative timeout cases use a smaller budget to keep this regression fast.
      const timeout = ["incomplete", "replaced-input"].includes(mode) ? 1500 : 30000;
      let settled = false;
      let blocked;
      const pending = importBackup(page, file, success, { timeout })
        .then(ms => ({ ms }), error => ({ error })).finally(() => { settled = true; });
      if (mode.startsWith("delayed-")) {
        await page.waitForFunction(() => window.importAudit.started !== null && performance.now() - window.importAudit.started >= 1200, null, { timeout: 30000, polling: 50 });
        assert.equal(settled, false, "Import must remain pending after 800 ms");
        assert.equal(await page.evaluate(() => window.__bodymap.records().length), 0);
        blocked = {
          elapsed: await page.evaluate(() => performance.now() - window.importAudit.started),
          state: 0,
          persisted: (await storedRecords(page)).length,
        };
        assert.equal(blocked.persisted, mode === "delayed-commit" ? 1000 : 0);
        if (out) await page.screenshot({ path: `${out}/${mode}-pending.png` });
        await page.evaluate(() => window.releaseImport());
      } else if (mode === "replaced-input") {
        await page.waitForFunction(() => window.importAudit.started !== null);
        await page.click('[data-t="tab.more"]');
        await page.waitForFunction(() => document.querySelector('.sheet.in .hidden-file')?.files.length === 0);
      }
      const result = await pending;
      const current = await page.evaluate(() => window.__bodymap.records());
      const persisted = await storedRecords(page);
      if (mode.startsWith("delayed-")) {
        assert.equal(result.error, undefined);
        assertRecordsEqual(current, records, mode + " state");
        assertRecordsEqual(persisted, records, mode + " IndexedDB");
        await page.reload();
        await page.waitForSelector('html[data-ready="1"]');
        assertRecordsEqual(await page.evaluate(() => window.__bodymap.records()), records, mode + " reload");
      } else if (["incomplete", "replaced-input"].includes(mode)) {
        assert.match(result.error?.message ?? "", /did not settle within 1500 ms/);
        assert.match(result.error.message, /"imported":0/);
        assert.match(result.error.message, /"pendingFile":"many.json"/);
        if (mode === "replaced-input") assert.match(result.error.message, /"inputConnected":false/);
        assert.equal(current.length, 0);
        assert.equal(persisted.length, 0);
      } else if (mode === "write-failure") {
        assert.match(result.error?.message ?? "", /without the expected success message/);
        assert.equal(current.length, 0);
        assert.equal(persisted.length, 0);
        assert.equal(await page.evaluate(() => window.importAudit.injected), 40);
      } else if (mode === "missing-record") {
        assert.match(result.error?.message ?? "", /without the expected success message/);
        assert.equal(persisted.length, 999);
        assert.throws(() => assertRecordsEqual(current, records, mode), /exact record count/);
      } else {
        assert.equal(result.error, undefined);
        assert.equal(persisted.length, 1000);
        assert.throws(() => assertRecordsEqual(current, records, mode), /nested content differ/);
        assert.throws(() => assertRecordsEqual(persisted, records, mode), /nested content differ/);
      }
      assert.deepEqual(errors, []);
      if (out) await page.screenshot({ path: `${out}/${mode}-result.png` });
      console.log(JSON.stringify({ browser: browser.version(), mode, blocked, state: current.length, persisted: persisted.length, elapsed: result.ms, rejected: result.error?.message, errors }));
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
  await new Promise(resolve => server.httpServer.close(resolve));
}
