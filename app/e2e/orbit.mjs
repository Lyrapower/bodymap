import { preview } from 'vite';
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
const server = await preview({build:{outDir:process.env.DIST || "dist"},preview:{host:'127.0.0.1',port:0}});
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
  const result=await page.evaluate(async()=>{
    const v=window.__bodymap.viewer,r=v.renderer;
    const mesh=v.model.layers.get("skin")[0],detail=mesh.geometry;
    const tick=()=>new Promise(res=>requestAnimationFrame(res));
    const sample=()=>[r.info.render.triangles,r.info.render.calls,r.info.memory.geometries];
    for(let i=0;i<10;i++){v.faceAzimuth(-i*.04);await tick()}
    let last=await tick(),times=[],moving;
    for(let i=1;i<=240;i++){
      v.faceAzimuth(Math.PI*i/60);
      const now=await tick();times.push(now-last);last=now;
      if(mesh.geometry!==detail) throw Error("motion mesh leaked into picking");
      if(i===20)moving=sample();
    }
    await tick(); await tick();
    times.sort((a,b)=>a-b);
    return {moving,rest:sample(),median:times[119],p95:times[227],lost:r.getContext().isContextLost()};
  });
  console.log(result);
  assert.equal(result.lost,false);
  assert.deepEqual(result.rest.slice(0,2),[121736,1]);
  assert.deepEqual(result.moving.slice(0,2),[60000,1]);
  assert.equal(result.moving[2],result.rest[2]);
  assert.deepEqual(errors,[]);
} finally {await browser.close();server.httpServer.close()}
