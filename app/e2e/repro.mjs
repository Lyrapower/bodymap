// Run against an unmodified production build and again with --fixed.
import { preview } from 'vite';
import { chromium } from 'playwright-core';
import { mkdirSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
const fixed = process.argv.includes('--fixed');
const out = process.env.OUT || 'e2e/out/recovery';
mkdirSync(out, {recursive:true});
const name = fixed ? 'repaired' : 'original';
const server = await preview({build:{outDir:process.env.RELAE_DIST || 'dist'},preview:{host:'127.0.0.1',port:0}});
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH, args:['--disable-webgl']});
try {
  const page = await browser.newPage({viewport:{width:390,height:844}, locale:'en-US', serviceWorkers:'block'});
  const errors=[], logs=[], external=[];
  page.on('pageerror', e=>errors.push(e.message));
  page.on('console', m=>{if(m.type()==='error')logs.push(m.text().slice(0,180))});
  await page.route('**/*', r => {
    if (!r.request().url().startsWith(url)) { external.push(r.request().url()); return r.abort(); }
    if (r.request().url()===url+'seed') return r.fulfill({contentType:'text/html',body:'<title>Isolated synthetic fixture</title>'});
    return r.continue();
  });
  await page.goto(url+'seed');
  await page.evaluate(async () => {
    const when='2026-03-04T09:00:00+00:00';
    const row={schema_version:'1.0', id:'00000000-0000-4000-8000-000000000006', kind:'episode',
      started_at:when, created_at:when, note:'Synthetic record 006', model_version:'z-anatomy-2024-v1',
      marks:[{location:{part_id:'femur',side:'left',depth:'bone',local:[.5,.5,.5]},shape:'point',intensity:4}]};
    await new Promise((resolve,reject)=>{
      const req=indexedDB.open('bodymap',1);
      req.onupgradeneeded=()=>req.result.createObjectStore('records',{keyPath:'id'});
      req.onerror=()=>reject(req.error);
      req.onsuccess=()=>{
        const tx=req.result.transaction('records','readwrite');
        tx.objectStore('records').add(row);
        tx.oncomplete=()=>{req.result.close(); resolve()};
        tx.onabort=()=>reject(tx.error);
      };
    });
    localStorage.setItem('bodymap.currentId',row.id);
  });
  await page.goto(url);
  if (fixed) await page.waitForSelector('html[data-records=ready][data-renderer=unavailable]');
  else await page.waitForTimeout(1000);
  const obs=await page.evaluate(()=>({
    webgl2:!!document.createElement('canvas').getContext('webgl2'), tabs:document.querySelectorAll('nav button').length,
    status:document.querySelector('.status')?.innerText, hook:typeof window.__bodymap,
    records:document.documentElement.dataset.records || null, ready:document.documentElement.dataset.ready || null
  }));
  await page.screenshot({path:out+'/'+name+'.png'});
  if(fixed){
    await page.click('[data-t="tab.history"]');
    await page.click('button.card');
    await page.getByText('Synthetic record 006').waitFor();
    await page.screenshot({path:out+'/repaired-detail.png',animations:'disabled'});
    obs.detail=true;
  }
  const result={browser:browser.version(), flag:'--disable-webgl', fixture:'one synthetic IDB episode with current pointer and mark', ...obs, errors,logs,external};
  console.log(JSON.stringify(result,null,2));
  writeFileSync(out+'/'+name+'.json',JSON.stringify(result,null,2)+'\n');
  assert.equal(obs.webgl2,false); assert.equal(obs.hook,'undefined'); assert.deepEqual(external,[]);
  assert.equal(obs.ready,null); assert.equal(obs.tabs,fixed?4:0);
  if (fixed) assert.deepEqual(errors,[]);
  else assert.match(errors.join(' '),/WebGL/i);
} finally {await browser.close();server.httpServer.close()}
