import { preview } from 'vite';
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
const out = 'e2e/out/detail';
mkdirSync(out,{recursive:true});
const server = await preview({preview:{host:'127.0.0.1',port:0}});
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH,
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
try {
  const page = await browser.newPage({viewport:{width:390,height:844},deviceScaleFactor:1,
    isMobile:true,hasTouch:true,locale:'en-US',reducedMotion:'reduce',serviceWorkers:'block'});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error') errors.push(m.text())});
  const url=server.resolvedUrls.local[0];
  await page.route('**/*',r=>r.request().url().startsWith(url)?r.continue():(errors.push('external request'),r.abort()));
  await page.goto(url+'?e2e');
  await page.waitForFunction(()=>window.__bodymap?.drawCalls()>0);
  const geometry=await page.evaluate(()=>{
    const v=window.__bodymap.viewer;
    const g=v.model.layers.get('skin')[0].geometry;
    let normals=0;
    for(const list of v.model.layers.values())for(const m of list){
      const n=m.geometry.attributes.normal;
      if(n.normalized && n.array instanceof Int16Array) normals+=n.count;
    }
    return {vertices:g.attributes.position.count,faces:g.index.count/3,normalBytesSaved:normals*6};
  });
  console.log(geometry);
  assert.ok(geometry.vertices>30018 && geometry.faces>60000 && geometry.normalBytesSaved>0);
  const shoulder=await page.evaluate(()=>window.__bodymap.screenOf(.156,1.352,.04));
  await page.touchscreen.tap(shoulder.x,shoulder.y);
  const btn=page.locator('.focus-mark');
  await btn.waitFor({state:'visible',timeout:5000});
  const shot=async name=>{
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    await page.screenshot({path:out+'/'+name+'.png'});
  };
  await shot('before');
  await btn.tap();
  const state=()=>page.evaluate(()=>{
    const a=window.__bodymap,v=a.viewer;
    return {target:a.cameraTarget(),point:v.picks[0].point.toArray(),camera:v.camera.position.toArray(),
      count:v.markers.length,records:JSON.stringify(a.records()),focus:v.isFocused,
      layers:v.layers().filter(l=>v.isVisible(l)),reveal:v.surface.uniforms.reveal.value};
  });
  const zoom=await state();
  assert.deepEqual(zoom.target,zoom.point);
  assert.ok(zoom.focus && zoom.count===1);
  await shot('focus');
  await page.locator('[data-layer=muscle]').tap();
  await shot('veil');
  const mixed=await state();
  assert.equal(mixed.reveal,1);
  assert.equal(mixed.records,zoom.records);
  assert.equal(await page.evaluate(()=>{
    const a=window.__bodymap,c=a.viewer.renderer.domElement;
    const original=c.toDataURL;
    try {
      c.toDataURL=()=>{throw Error("simulated readback failure")};
      a.snapshot(0);
      return false;
    }catch(e){return e.message==="simulated readback failure"}
    finally{c.toDataURL=original}
  }),true);
  assert.deepEqual(await state(),mixed);
  assert.ok(await page.evaluate(()=>window.__bodymap.snapshot(Math.PI).startsWith('data:image/png')));
  assert.deepEqual(await state(),mixed);
  await page.locator('[data-layer=skin]').tap();
  assert.ok(await btn.isDisabled());
  assert.equal((await state()).focus,false);
  await page.locator('[data-layer=skin]').tap();
  await page.locator('[data-layer=muscle]').tap();
  await page.locator('.switch').tap();
  await btn.focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(()=>window.__bodymap.viewer.isFocused && !window.__bodymap.viewer.tween);
  await btn.tap();
  await page.waitForFunction(()=>!window.__bodymap.viewer.tween);
  assert.deepEqual((await state()).target,[0,.93,0]);
  await page.locator('[data-layer=bone]').tap();
  await page.waitForFunction(()=>window.__bodymap.viewer.surface.uniforms.reveal.value===1);
  assert.equal((await state()).records,zoom.records);
  assert.deepEqual(errors,[]);
  console.log('Focus, reduced motion, layer guard, failed and successful export, keyboard and reset verified');
} finally {await browser.close();server.httpServer.close()}
