// A real tap and IndexedDB reads. Loopback-only test hook for mesh identity and reprojection.
import { chromium } from 'playwright-core';
import { preview } from 'vite';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';

const negative = process.argv.includes('--negative-control');
const pristine = process.argv.includes('--pristine-control');
assert.ok(!(pristine && negative));
const dist = resolve(process.env.RELAE_DIST || 'dist');
const trusted = JSON.parse(readFileSync('public/model/body.parts.json', 'utf8'));
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const forged = structuredClone(trusted);
// Keep a valid shape, count and model version. A version check alone cannot detect this.
forged.nodes['Frontal bone'].part_id = 'synthetic_wrong_id';
forged.nodes['Lateral rectus muscle.l'].side = 'right';
assert.equal(Object.keys(trusted.nodes).length, 796);
const server = await preview({build:{outDir:dist}, preview:{host:'127.0.0.1',port:0}});
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH,
  args:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-networking']});
try {
  const page = await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true,
    deviceScaleFactor:1,locale:'en-US',reducedMotion:'reduce',serviceWorkers:'block'});
  const errors = [], unexpected = [];
  page.setDefaultTimeout(20000);
  page.on('pageerror',e=>errors.push(e.message));
  let mode = 'normal', hits = 0;
  await page.route('**/*',route=>{
    const url = route.request().url();
    if (!url.startsWith(base)) { unexpected.push(url); return route.abort(); }
    if (url === base+'model/body.parts.json') {
      hits++;
      if (mode === 'missing') return route.fulfill({status:503,body:''});
      if (mode === 'tampered') return route.fulfill({status:200,json:forged});
      if (mode === 'wrong-version')
        return route.fulfill({status:200,json:{...trusted,model_version:'synthetic_wrong_version'}});
    }
    return route.continue();
  });
  const read = () => page.evaluate(()=>new Promise((ok,fail)=>{
    const open = indexedDB.open('bodymap',1);
    open.onerror = () => fail(open.error);
    open.onsuccess = () => {
      const db = open.result;
      const rows = db.transaction('records').objectStore('records').getAll();
      rows.onsuccess = () => {db.close(); ok({id:localStorage.getItem('bodymap.currentId'), rows:rows.result});};
      rows.onerror = () => fail(rows.error);
    };
  }));
  const ready = () => page.waitForSelector('html[data-ready="1"]');
  console.log(JSON.stringify({negative,pristine,chromium:browser.version(),buildIndex:digest(readFileSync(resolve(dist,'index.html'))),
    trustedParts:digest(readFileSync('public/model/body.parts.json'))}));
  await page.goto(base+'?e2e'); await ready();
  await page.touchscreen.tap(195,138);
  await page.locator('.focus-mark').waitFor();
  const before = await read();
  assert.equal(before.rows.length,1);
  const row = before.rows[0];
  assert.equal(before.id,row.id);
  assert.equal(row.model_version,trusted.model_version);
  assert.equal(row.marks.length,1);
  assert.equal(row.marks[0].location.part_id,'frontal');
  console.log(JSON.stringify({tap:[195,138],part:'frontal',storage:digest(JSON.stringify(before))}));
  assert.equal(await page.evaluate(()=>window.__bodymap.viewer.picks.length),1);
  let reference;
  for (mode of ['normal','missing','tampered','wrong-version','recovered']) {
    hits = 0;
    await page.reload(); await ready();
    assert.equal(hits,1);
    assert.deepEqual(await read(),before);
    const result = await page.evaluate(()=>{
      const view = window.__bodymap.viewer;
      return {
        version:view.model.modelVersion,
        parts:view.model.parts.map(({nodeName,info})=>[nodeName,info.part_id,info.side,info.layer]),
        picks:view.picks.map(p=>({location:p.location,point:p.point.toArray()})),
        visible:view.markers.filter(m=>m.mesh.visible).length,
        healthy:!view.renderer.getContext().isContextLost() && view.renderer.info.render.triangles > 0,
      };
    });
    assert.equal(result.healthy,true);
    assert.equal(result.parts.length,796);
    assert.equal(new Set(result.parts.map(p=>p[0])).size,796);
    const mismatches = result.parts.filter(([name,id,side,layer])=>{
      const ref = trusted.nodes[name];
      return !ref || ref.part_id !== id || ref.side !== side || ref.layer !== layer;
    });
    console.log(JSON.stringify({mode,version:result.version,mismatches:mismatches.length,
      picks:result.picks.length,visible:result.visible,storageUnchanged:true}));
    if (pristine) {
      assert.equal(mode,'normal');
      assert.deepEqual(mismatches,[]);
      assert.equal(result.version,trusted.model_version);
      assert.equal(result.picks.length,0);
      assert.equal(result.visible,0);
      console.log('Pristine control reproduced missing mark on first reload with valid metadata and unchanged storage');
      break;
    }
    if (negative && (mode === 'missing' || mode === 'tampered')) {
      assert.ok(mismatches.some(p=>p[0]==='Frontal bone'));
      assert.equal(result.picks.length,0);
      assert.equal(result.visible,0);
    } else {
      assert.deepEqual(mismatches,[]);
      const expectedVersion = mode === 'missing' ? 'unknown' :
        mode === 'wrong-version' ? (negative ? 'synthetic_wrong_version' : 'unknown') : trusted.model_version;
      assert.equal(result.version,expectedVersion);
      assert.equal(result.visible,1);
      assert.equal(result.picks.length,1);
      assert.deepEqual(result.picks[0].location,row.marks[0].location);
      assert.ok(result.picks[0].point.every(Number.isFinite));
      if (mode === 'normal') reference = result.picks;
      else assert.deepEqual(result.picks,reference);
    }
  }
  assert.deepEqual(errors,[]);
  assert.deepEqual(unexpected,[]);
  console.log(JSON.stringify({errors,unexpected}));
} finally { await browser.close(); server.httpServer.close(); }
