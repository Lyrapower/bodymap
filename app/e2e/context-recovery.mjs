// No state injection or ?e2e. Use browser-native context loss, assert persistent
// effects independently via IDB, and verify a new real draw after each restore.
import { preview } from 'vite';
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
const out = process.env.OUT || 'e2e/out/recovery';
mkdirSync(out,{recursive:true});
const server = await preview({preview:{host:'127.0.0.1',port:0}});
const url=server.resolvedUrls.local[0];
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const hash = x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
console.log(JSON.stringify({chromium:browser.version(),driver:'swiftshader',hook:false}));
async function scenario(name, body) {
  const c=await browser.newContext({viewport:{width:390,height:844},locale:'en-US',
    isMobile:true,hasTouch:true,reducedMotion:'reduce',serviceWorkers:'block'});
  const p=await c.newPage(), errors=[], external=[], consoleErrors=[];
  p.setDefaultTimeout(12000);
  p.on('pageerror',e=>errors.push(e.message));
  p.on('console',m=>{if(m.type()==='error') consoleErrors.push(m.text().slice(0,120))});
  let models=0;
  await c.route('**/*', r=>{
    const u=r.request().url();
    if (!u.startsWith(url)) { external.push(u); return r.abort(); }
    if (u.endsWith('.glb')) models++;
    return r.continue();
  });
  await p.addInitScript(()=>{
    window.audit={draws:0,events:[],faults:0};
    const proto=WebGL2RenderingContext.prototype;
    const draw=proto.drawElements;
    proto.drawElements=function(...a){
      if(window.failDraw) {
        window.failDraw=false; window.audit.faults++;
        throw Error('Synthetic GL draw interruption');
      }
      const result=draw.apply(this,a);
      if(!this.isContextLost() && a[1]>100000) window.audit.draws++;
      return result;
    };
    for (const type of ['webglcontextlost','webglcontextrestored'])
      window.addEventListener(type,e=>window.audit.events.push([e.type,e.isTrusted]),true);
  });
  const wait=state=>p.waitForSelector('html[data-records="ready"][data-renderer="'+state+'"]');
  const read=()=>p.evaluate(async()=>new Promise((resolve,reject)=>{
    const req=indexedDB.open('bodymap',1);
    req.onerror=()=>reject(req.error);
    req.onsuccess=()=>{
      const db=req.result, q=db.transaction('records').objectStore('records').getAll();
      q.onsuccess=()=>{db.close();resolve({id:localStorage.getItem('bodymap.currentId'),rows:q.result})};
      q.onerror=()=>reject(q.error);
    };
  }));
  const ready=async(min=0)=>{
    await wait('ready');
    await p.waitForFunction(n=>document.documentElement.dataset.ready==='1' &&
      window.audit.draws>n && !document.querySelector('#scene').getContext('webgl2').isContextLost(),min);
    assert.equal(await p.locator('canvas').count(),1);
    assert.equal(await p.locator('nav button').count(),4);
  };
  const lose=async()=>{
    const draws=await p.evaluate(()=>{
      const canvas=document.querySelector('#scene');
      const gl=canvas.getContext('webgl2');
      window.oldCanvas=canvas;
      window.ext=gl.getExtension('WEBGL_lose_context');
      window.ext.loseContext();
      if (!gl.isContextLost()) throw Error('Context loss did not occur');
      return window.audit.draws;
    });
    await wait('lost');
    assert.equal(await p.locator('html[data-ready]').count(),0);
    assert.equal(await p.locator('#scene:visible,.flip:visible,.focus-mark:visible').count(),0);
    await p.waitForTimeout(220);
    assert.equal(await p.evaluate(()=>window.audit.draws),draws);
    return draws;
  };
  const restore=async n=>{await p.evaluate(()=>window.ext.restoreContext());await ready(n)};
  const tab=k=>p.locator('nav [data-t="tab.'+k+'"]').tap();
  const shot=label=>p.screenshot({path:out+'/'+label+'.png',animations:'disabled'});
  try {
    const info=await body({p,c,read,ready,lose,restore,tab,wait,shot});
    assert.equal(await p.evaluate(()=>typeof window.__bodymap),'undefined');
    const audit=await p.evaluate(()=>window.audit);
    console.log(JSON.stringify({name,...info,...audit,models,errors,consoleErrors,external}));
    assert.deepEqual(errors,[]);assert.deepEqual(external,[]);
    assert.ok(audit.events.every(([,trusted])=>trusted));
    if(name==='context cycles') {
      assert.equal(models,1);
      assert.deepEqual(audit.events.map(x=>x[0]),Array(3).fill(['webglcontextlost','webglcontextrestored']).flat().concat('webglcontextlost'));
      assert.deepEqual(consoleErrors,[]);
    }
  } catch(e) {
    console.error(name,errors,consoleErrors, await p.evaluate(()=>({...document.documentElement.dataset,...window.audit})));
    await shot('diagnostic');
    throw e;
  } finally {await c.close()}
}
try {
  await scenario('context cycles',async({p,c,read,ready,lose,restore,tab,shot})=>{
    await p.goto(url); await ready();
    await p.touchscreen.tap(230,215);
    await p.locator('.focus-mark').waitFor();
    await p.tap('[data-layer=muscle]');
    await p.tap('[data-finish=lines]');
    const before=await read();
    assert.equal(before.rows.length,1);assert.equal(before.rows[0].marks.length,1);
    assert.equal(before.rows[0].model_version,'z-anatomy-2024-v1');
    await shot('marked');
    await tab('history');await p.tap('.sheet.in .card');
    const show=p.locator('.sheet.in button[data-t=on_body]');
    assert.ok(await show.isEnabled());
    await c.setOffline(true);
    for(let i=0;i<3;i++){
      const draws=await lose();
      assert.ok(await show.isDisabled());
      await p.evaluate(()=>{
        const b=document.querySelector('.sheet.in [data-t=on_body]');
        b.dispatchEvent(new MouseEvent('click',{bubbles:true}));
        for(const type of ['pointerdown','pointerup']) window.oldCanvas.dispatchEvent(
          new PointerEvent(type,{clientX:230,clientY:215,pointerId:11}));
      });
      assert.ok(await show.isVisible());
      assert.deepEqual(await read(),before);
      await restore(draws);
      assert.ok(await show.isEnabled());
      assert.equal(await p.locator('[data-layer=muscle]').getAttribute('aria-pressed'),'true');
      assert.equal(await p.locator('[data-finish=lines]').getAttribute('aria-pressed'),'true');
      assert.deepEqual(await read(),before);
    }
    await show.tap();
    await p.locator('.sheet').first().waitFor({state:'detached'});
    await shot('restored');
    const n=await lose();
    await shot('lost');
    await p.tap('.retry-3d');
    await ready(n);
    assert.equal(await p.evaluate(()=>window.oldCanvas===document.querySelector('canvas')),false);
    await p.evaluate(()=>{
      for (const type of ['webglcontextlost','webglcontextrestored']) window.oldCanvas.dispatchEvent(new Event(type));
    });
    await p.waitForTimeout(280);
    assert.deepEqual(await read(),before);
    assert.equal(await p.locator('[data-ready="1"]').count(),1);
    await p.touchscreen.tap(224,210);
    await p.waitForFunction(()=>document.querySelector('.readout:not([hidden])'));
    await p.waitForTimeout(450);
    const after=await read();
    assert.equal(after.rows.length,2);
    const next=after.rows.find(r=>r.supersedes===before.id);
    assert.equal(next.id,after.id);assert.equal(next.marks.length,2);
    assert.deepEqual(next.marks[0],before.rows[0].marks[0]);
    return {offline:true,unchangedForThreeCycles:hash(before),oneNewRevisionAfterOneTap:true};
  });
  await scenario('slow model, loss during request',async({p,read,ready,lose,restore,tab,wait})=>{
    let release,block=true;
    const held=new Promise(resolve=>release=resolve);
    await p.route('**/model/body.glb',async r=>{
      if(block){block=false;await held;await r.fulfill({status:503,body:''}).catch(()=>{});}
      else await r.fallback();
    });
    const first=p.waitForRequest('**/model/body.glb');
    await p.goto(url);await first;await wait('loading');
    await p.tap('button[data-t=quick]');
    await tab('history');await p.locator('.sheet.in .card').waitFor();
    const before=await read();assert.equal(before.rows.length,1);
    const n=await lose();await restore(n);
    release();
    await p.waitForTimeout(400); await ready(n);
    assert.deepEqual(await read(),before);
    assert.ok(await p.locator('.sheet.in .card').isVisible());
    return {historyWhileLoading:true,late503Ignored:true};
  });
  await scenario('constructor throw and manual retry',async({p,wait,ready})=>{
    await p.addInitScript(()=>{
      const proto=WebGL2RenderingContext.prototype, original=proto.getContextAttributes;
      proto.getContextAttributes=function(){
        proto.getContextAttributes=original;
        window.audit.faults++;
        throw Error('Synthetic constructor failure');
      };
    });
    await p.goto(url);await wait('unavailable');
    assert.equal(await p.evaluate(()=>window.audit.faults),1);
    await p.tap('button[data-t=quick]');await p.locator('.rec-line').waitFor();
    await p.tap('.retry-3d');await ready();
    assert.ok(await p.locator('.rec-line').isVisible());
  });
  await scenario('first draw and later frame throw',async({p,wait,ready,read})=>{
    await p.addInitScript(()=>{window.failDraw=true});
    await p.goto(url);await wait('unavailable');
    assert.equal(await p.locator('[data-ready]').count(),0);
    await p.tap('.retry-3d');await ready();
    await p.touchscreen.tap(230,215);await p.locator('.focus-mark').waitFor();
    const before=await read();
    const n=await p.evaluate(()=>{window.failDraw=true;document.querySelector('.flip').click();return window.audit.draws});
    await wait('unavailable');
    await p.tap('.retry-3d');await ready(n);
    await p.locator('.focus-mark').waitFor();
    assert.deepEqual(await read(),before);
    assert.equal(await p.evaluate(()=>window.audit.faults),2);
  });
} finally {await browser.close();server.httpServer.close()}
