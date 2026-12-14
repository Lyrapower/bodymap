// Exercise the shipped controls, including interruption by a real touch.
import { preview } from "vite";
import { chromium, webkit } from "playwright-core";
import assert from "node:assert/strict";
const server = await preview({preview:{host:"127.0.0.1",port:0}});
const browser = process.env.E2E_ENGINE==="webkit" ? await webkit.launch() :
  await chromium.launch({executablePath:process.env.CHROMIUM_PATH,
    args:["--use-angle=swiftshader","--enable-unsafe-swiftshader"]});
try {
  const page = await browser.newPage({viewport:{width:390,height:844},hasTouch:true,
    locale:"en-US",reducedMotion:"reduce",serviceWorkers:"block"});
  const errors=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.goto(server.resolvedUrls.local[0]+"?e2e");
  await page.waitForFunction(()=>window.__bodymap?.drawCalls()>0);
  const flip = page.getByRole("button",{name:/180°/});
  const facing = () => page.evaluate(()=>Math.cos(window.__bodymap.viewer.controls.getAzimuthalAngle()));
  await flip.tap();
  assert.ok(await facing() < -.999);
  await flip.focus();
  await page.keyboard.press("Enter");
  assert.ok(await facing() > .999);
  await page.locator(".switch").tap();
  // Start the turn in capture phase, before OrbitControls sees a real
  // touch. A remote browser may take longer than the turn between RPCs.
  const pt = await page.evaluate(()=>{
    document.querySelector("#scene").addEventListener("pointerdown",()=>{
      document.querySelector(".flip").click();
      window.turnAtTouch = !!window.__bodymap.viewer.turn;
    },{capture:true,once:true});
    return window.__bodymap.screenOf(0,1.25,0);
  });
  await page.touchscreen.tap(pt.x,pt.y);
  assert.equal(await page.evaluate(()=>window.turnAtTouch),true);
  assert.equal(await page.evaluate(()=>window.__bodymap.viewer.turn),null);
  assert.equal(await page.evaluate(()=>window.__bodymap.picks().length),0);
  await page.evaluate(()=>window.__bodymap.faceAzimuth(0));
  await flip.tap();
  await page.waitForFunction(()=>window.__bodymap.viewer.turn===null);
  assert.ok(await facing() < -.999);
  assert.equal(await page.evaluate(()=>window.__bodymap.picks().length),0);
  for (const width of [375,760,1024,1440]) {
    await page.setViewportSize({width,height:760});
    await page.waitForFunction(()=>!window.__bodymap.viewer.tween && Math.abs(
      window.__bodymap.screenOf(0,.93,0).x -
      (innerWidth<760 ? innerWidth : document.querySelector(".dock").getBoundingClientRect().left)/2
    )<1);
    const gap = await page.evaluate(()=>document.querySelector(".view-dock").getBoundingClientRect().left -
      window.__bodymap.screenOf(-.334,.93,0).x);
    assert.ok(gap>0, "hand under controls at "+width);
  }
  await page.setViewportSize({width:375,height:667});
  await page.locator(".switch").tap();
  await page.evaluate(()=>window.__bodymap.faceAzimuth(0));
  await page.locator("[data-view=full]").tap();
  const chest = await page.evaluate(()=>window.__bodymap.screenOf(.08,1.28,.06));
  await page.touchscreen.tap(chest.x,chest.y);
  const expand = page.locator(".compact");
  await expand.waitFor({state:"visible"});
  const top = () => page.locator(".panel").evaluate(el=>el.getBoundingClientRect().top);
  const initial = await top();
  await expand.tap();
  assert.ok((await top())-initial>50);
  assert.equal(await page.locator(".where strong").isVisible(),true);
  assert.equal(await page.locator(".readout input[type=range]").isVisible(),false);
  assert.equal(await page.locator(".rec-actions").isVisible(),true);
  await expand.tap();
  assert.equal(await page.locator(".readout input[type=range]").isVisible(),true);
  assert.equal(await page.evaluate(()=>window.__bodymap.picks().length),1);
  assert.deepEqual(errors,[]);
  console.log("Reduced motion, keyboard, interrupted touch, animated turn and four viewport widths verified");
} finally {await browser.close();server.httpServer.close()}
