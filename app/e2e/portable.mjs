import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
  const page=await browser.newPage({viewport:{width:390,height:844},hasTouch:true,
    serviceWorkers:'block',locale:'en-US',offline:true,reducedMotion:'reduce'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,200))});
  page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push('remote request')});
  await page.goto(pathToFileURL('RELAE.html').href);
  try{
    await page.waitForSelector('html[data-ready="1"]',{timeout:10000});
    assert.equal(await page.evaluate(()=>typeof window.__bodymap),'undefined');
    await page.touchscreen.tap(230,215);
    await page.locator('.focus-mark').tap({timeout:5000});
    await page.locator('[data-layer=muscle]').tap();
    assert.ok((await page.locator('.where strong').innerText()).length>1);
    await page.reload();
    await page.waitForSelector('html[data-ready="1"]',{timeout:10000});
  } finally {assert.deepEqual(errors,[])}
  console.log('Offline single-file launch, tap, focus, muscle and reload verified');
} finally {await browser.close()}
