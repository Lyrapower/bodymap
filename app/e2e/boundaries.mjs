// Chromium fault injection. Temporary contexts, local bytes and synthetic entries only.
import {chromium} from 'playwright-core';
import {preview} from 'vite';
import assert from 'node:assert/strict';
import {readFileSync, writeFileSync, mkdtempSync, rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {pathToFileURL} from 'node:url';
const server=await preview({preview:{host:'127.0.0.1',port:0}});
const url=server.resolvedUrls.local[0];
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--use-angle=swiftshader','--enable-unsafe-swiftshader']});
const temp=mkdtempSync(join(tmpdir(),'relae-synthetic-'));
const disk=pathToFileURL(join(temp,'sample.html'));
const fixture='https://relae.test/';
const types={js:'text/javascript',css:'text/css',html:'text/html'};
const staticFiles=new Map();
for(const path of ['index.html',...readFileSync('dist/index.html','utf8').match(/assets\/[\w.-]+\.(?:js|css)/g)])
  staticFiles.set(path,{contentType:types[path.split('.').pop()],body:readFileSync('dist/'+path)});
console.log('Chromium',browser.version());
async function test(name,fn) {
  const ctx=await browser.newContext({serviceWorkers:'block',reducedMotion:'reduce',viewport:{width:375,height:667}});
  const p=await ctx.newPage(),errors=[],unexpected=[];
  p.setDefaultTimeout(12000);
  p.on('pageerror',e=>errors.push(e.message));
  await ctx.route('**/*',r=>{
    const u=r.request().url();
    if (u.startsWith(url) || u.startsWith('file:')) return r.continue();
    if (u.startsWith(fixture)) {
      const data=staticFiles.get(new URL(u).pathname.slice(1) || 'index.html');
      if(data) return r.fulfill(data);
    }
    unexpected.push(u);return r.abort();
  });
  try {
    const wait=state=>p.waitForSelector('html[data-records="ready"][data-renderer="'+state+'"]');
    const revision=async()=>{
      await p.click('[data-t=quick]');
      await p.locator('.rec-line').waitFor();
      await p.click('nav [data-t="tab.history"]');
      await p.click('.sheet.in .card');
      await p.locator('.sheet.in .detail').waitFor();
      assert.equal(await p.locator('.detail [data-t=on_body]').isDisabled(),true);
      await p.click('nav [data-t="tab.map"]');
      return p.evaluate(()=>localStorage.getItem('bodymap.currentId'));
    };
    const detail=await fn(p,wait,revision);
    assert.deepEqual(errors,[]); assert.deepEqual(unexpected,[]);
    assert.equal(await p.evaluate(()=>typeof window.__bodymap),'undefined');
    console.log(JSON.stringify({name,detail,errors,unexpected}));
  } catch(e) {console.error(name,errors,unexpected);throw e}
  finally {await ctx.close()}
}
try {
  await test('unreadable storage cannot masquerade as empty history',async p=>{
    await p.addInitScript(()=>{
      Object.defineProperty(window,'indexedDB',{value:undefined});
      localStorage.setItem('bodymap.records','{broken');
    });
    await p.goto(url);
    await p.waitForSelector('html[data-records=error][data-renderer=idle]');
    assert.equal(await p.locator('nav button:disabled').count(),4);
    assert.equal(await p.locator('[data-t=quick],.retry-3d').count(),0);
    assert.equal(await p.evaluate(()=>localStorage.getItem('bodymap.records')),'{broken');
  });
  await test('hosted query cannot enable test store, thrown context access',async(p,wait,revision)=>{
    await p.addInitScript(()=>{
      const get=HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext=function(kind,...args){
        if(kind==='webgl2') {
          const root=document.documentElement;
          window.bootOrder=[root.dataset.records,document.querySelectorAll('nav button:enabled').length];
          throw Error('WebGL denied');
        }
        return get.call(this,kind,...args);
      };
    });
    // All requests intercepted above. The reserved test origin never reaches DNS.
    await p.goto(fixture+'?e2e=1');await wait('unavailable');
    assert.deepEqual(await p.evaluate(()=>window.bootOrder),['ready',4]);
    const id=await revision();assert.ok(id);
    await p.reload();await wait('unavailable');
    assert.equal(await p.evaluate(()=>localStorage.getItem('bodymap.currentId')),id);
    return {bootOrder:['records ready','four enabled tabs','WebGL probe'],hook:false};
  });
  await test('invalid 200 and redirect rejected before retry',async(p,wait,revision)=>{
    let hits=0;
    await p.route('**/model/body.glb',r=>{
      hits++;
      if(hits===1) return r.fulfill({status:200,body:'<html>synthetic invalid GLB</html>'});
      if(hits===2) return r.fulfill({status:302,headers:{location:url+'unexpected-redirect'}});
      return r.continue();
    });
    p.on('request',r=>assert.notEqual(r.url(),url+'unexpected-redirect'));
    await p.goto(url);await wait('model-error');
    const id=await revision();
    await p.click('.retry-3d');await wait('model-error');
    await p.click('.retry-3d');await wait('ready');
    assert.equal(hits,3); assert.equal(await p.evaluate(()=>localStorage.getItem('bodymap.currentId')),id);
    await p.mouse.click(187,205);
    await p.waitForSelector('.focus-mark');
    const rows=await p.evaluate(()=>new Promise((resolve,reject)=>{
      const req=indexedDB.open('bodymap',1);
      req.onerror=()=>reject(req.error);
      req.onsuccess=()=>{
        const db=req.result, q=db.transaction('records').objectStore('records').getAll();
        q.onsuccess=()=>{db.close();resolve(q.result)};
        q.onerror=()=>reject(q.error);
      };
    }));
    assert.equal(rows.length,2);
    const initial=rows.find(row=>row.id===id), marked=rows.find(row=>row.supersedes===id);
    assert.deepEqual(initial.marks,[]);
    assert.equal(initial.model_version,'unknown');
    assert.equal(marked.marks.length,1);
    assert.equal(marked.model_version,'z-anatomy-2024-v1');
    return {hits,original:initial.model_version,firstMark:marked.model_version};
  });
  await test('portable malformed embedded GLB, file reload',async(p,wait,revision)=>{
    const html=readFileSync('RELAE.html','utf8').replace(/(id="embedded-body">)[^<]+/,'$1!!!');
    assert.ok(html.includes('id="embedded-body">!!!'));
    writeFileSync(disk,html);
    await p.context().setOffline(true);
    await p.goto(disk.href+'?e2e=1');await wait('model-error');
    const id=await revision();
    await p.reload();await wait('model-error');
    assert.equal(await p.evaluate(()=>localStorage.getItem('bodymap.currentId')),id);
    await p.click('nav [data-t="tab.history"]');
    await p.locator('.sheet.in .card').waitFor();
    assert.equal(await p.locator('.card').count(),1);
  });
  await test('decoder unavailable',async(p,wait,revision)=>{
    await p.addInitScript(()=>Object.defineProperty(window,'WebAssembly',{value:undefined}));
    await p.goto(url);await wait('model-error');
    assert.ok(await revision());
  });
  await test('stalled GLB, natural timeout and fresh retry',async(p,wait,revision)=>{
    let release, first=true;
    const held=new Promise(resolve=>release=resolve);
    await p.route('**/model/body.glb',async r=>{
      if (!first) return r.continue();
      first=false;await held;
      await r.fulfill({status:503,body:''}).catch(()=>{});
    });
    const start=Date.now(), hit=p.waitForRequest('**/model/body.glb');
    await p.goto(url);await hit;await wait('loading');
    const id=await revision();
    await p.waitForSelector('html[data-renderer=model-error] .retry-3d',{timeout:38000});
    const elapsed=Date.now()-start;
    assert.ok(elapsed>29000);
    await p.click('.retry-3d');await wait('ready');
    release();await p.waitForTimeout(300);
    assert.equal(await p.evaluate(()=>localStorage.getItem('bodymap.currentId')),id);
    await wait('ready');
    return {elapsedMs:elapsed};
  });
} finally {await browser.close();server.httpServer.close();rmSync(temp,{recursive:true,force:true})}
