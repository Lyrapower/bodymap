import { preview } from 'vite';
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
const out = 'e2e/out/portrait';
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
  console.log('first observed draw (ms)',await page.evaluate(()=>Math.round(performance.now())));
  if(!process.env.BASELINE){
  const check = await page.evaluate(()=>{
    const m = window.__bodymap.viewer.model;
    let total = 0;
    for(const [layer,meshes] of m.layers){
      let face=0;
      for(const part of m.parts.filter(p=>p.info.layer===layer)){
        for (const {geometry:g} of part.meshes) {
          const count=(g.index?.count ?? g.attributes.position.count)/3;
          for(const faceIndex of [face,face+count-1]){
            if(m.partAt({object:meshes[0],faceIndex})!==part) throw Error(part.nodeName);
          }
          face+=count;
          total++;
        }
      }
    }
    return total;
  });
  assert.equal(check,796);
  console.log('First and last face identities:',check);
  }
  const shots = page.locator('[data-finish]');
  if (!process.env.BASELINE) assert.equal(await shots.count(),3);
  for(let i=0;i<Math.max(await shots.count(),1);i++){
    if(await shots.count()) await shots.nth(i).click();
    await page.waitForTimeout(350);
    await page.screenshot({path:out+'/look'+i+'.png'});
  }
  for(const layer of ['skin','muscle','bone']){
    const result=await page.evaluate(async layer=>{
      const api=window.__bodymap, v=api.viewer;
      v.setLayer(layer,true);
      for(const other of v.layers()) if(other!==layer)v.setLayer(other,false);
      const frame=()=>new Promise(r=>requestAnimationFrame(r));
      await frame();
      const start=performance.now();
      for(let i=0;i<12;i++){v.faceAzimuth(i*.06);await frame()}
      return {calls:api.drawCalls(),triangles:v.renderer.info.render.triangles,fps:+(12000/(performance.now()-start)).toFixed(1)};
    },layer);
    console.log(layer,result);
    if(!process.env.BASELINE)assert.equal(result.calls,1);
    await page.screenshot({path:out+'/'+layer+'.png'});
  }
  assert.deepEqual(errors,[]);
} finally {await browser.close();server.httpServer.close()}
