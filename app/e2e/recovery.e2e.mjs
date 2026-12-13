// Production build, isolated profiles, synthetic records only. No application test hooks.
import assert from "node:assert/strict";
import { preview } from "vite";
import { chromium } from "playwright-core";

const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
const url = server.resolvedUrls.local[0];
const launch = async args => chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args });
const synthetic = "RELAE synthetic episode 006";
const degraded = reason => `html[data-records="ready"][data-renderer="${reason}"]:not([data-ready])`;
const ready = 'html[data-records="ready"][data-renderer="ready"][data-ready="1"]';

async function check(disableWebGL) {
  const browser = await launch(disableWebGL ? ["--disable-webgl"] : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"]);
  try {
    const page = await browser.newPage({ serviceWorkers: "block", reducedMotion: "reduce", viewport: { width: 375, height: 667 } });
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    let attempts = 0;
    await page.route("**/model/*.glb", r => ++attempts === 1 ? r.fulfill({ status: 503, body: "" }) : r.continue());
    await page.goto(url);
    await page.waitForSelector(degraded(disableWebGL ? "unavailable" : "model-error"));
    assert.equal(await page.locator("nav button").count(), 4);
    assert.equal(await page.evaluate(() => typeof window.__bodymap), "undefined");
    await page.click('[data-t="quick"]');
    await page.click('[data-t="details"]');
    await page.fill('[data-t-aria="context.activity"]', synthetic);
    await page.click('.sheet.in [data-t="save"]');
    await page.waitForSelector(".sheet", { state: "detached" });
    if (disableWebGL) {
      await page.reload();
      await page.waitForSelector(degraded("unavailable"));
      await page.click(".retry-3d");
      await page.waitForSelector(degraded("unavailable"));
      assert.equal(await page.evaluate(() => !!document.createElement("canvas").getContext("webgl2")), false);
      assert.equal(attempts, 0);
    } else {
      await page.click(".retry-3d");
      await page.waitForSelector(ready);
      assert.equal(attempts, 2);
      await page.evaluate(() => {
        const gl = document.querySelector("#scene").getContext("webgl2");
        window.loss = gl.getExtension("WEBGL_lose_context");
        window.loss.loseContext();
      });
      await page.waitForSelector(degraded("lost"));
    }
    assert.equal(await page.isVisible("#scene"), false);
    await page.click('[data-t="tab.history.open"]');
    await page.click('.sheet.in .card[data-kind="episode"]');
    await page.getByText(synthetic, { exact: true }).waitFor();
    assert.equal(await page.isDisabled('[data-t="on_body"]'), true);
    if (!disableWebGL) {
      await page.evaluate(() => window.loss.restoreContext());
      await page.waitForSelector(ready);
      assert.equal(await page.isEnabled('[data-t="on_body"]'), true);
      await page.click('[data-t="on_body"]');
      await page.waitForSelector("#scene");
      assert.equal(attempts, 2);
    }
    assert.deepEqual(errors, []);
    console.log("ok", browser.version(), disableWebGL ? "no WebGL, save, reload, retry, history" : "model 503, retry, native loss, history and native restoration");
  } finally {
    await browser.close();
  }
}

try {
  await check(true);
  await check(false);
} finally {
  await new Promise(resolve => server.httpServer.close(resolve));
}
