// Run from app/ after npm run build, without test hooks. Defaults to the GLB recovery case.
// --runtime or --no-webgl for further fault cases. --upgrade needs RELAE_OLD_DIST.
// Set RELAE_DIST to pristine PR #6 output for --baseline (expects failed worker install).
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, extname } from 'node:path';
import { createHash } from 'node:crypto';

const root = process.env.RELAE_DIST || 'dist';
const baseline = process.argv.includes('--baseline');
const upgrade = process.argv.includes('--upgrade');
const runtime = process.argv.includes('--runtime');
const noGL = process.argv.includes('--no-webgl');
assert.ok([baseline,upgrade,runtime,noGL].filter(Boolean).length <= 1);
if (upgrade) assert.ok(process.env.RELAE_OLD_DIST,'--upgrade requires RELAE_OLD_DIST');
const build = root => new Map(readdirSync(root,{recursive:true}).filter(f => statSync(join(root,f)).isFile())
  .map(f => [f.replaceAll('\\','/'),readFileSync(join(root,f))]));
let files = build(upgrade ? process.env.RELAE_OLD_DIST : root);
const hash = data => createHash('sha256').update(data).digest('hex');
const mime = {'.js':'text/javascript','.css':'text/css','.html':'text/html','.json':'application/json','.glb':'model/gltf-binary'};
const model = 'model/body.glb';
let fault = upgrade ? 'ok' : '503', offline = false, brokenShell = false;
const target = runtime ? [...files.keys()].find(f=>/^assets\/runtime-.*\.js$/.test(f)) : model;
assert.ok(target);

const requests = [], unexpected = [];
const server = createServer((req,res) => {
  if (offline) return req.socket.destroy();
  const file = req.url.slice('/bodymap/'.length) || 'index.html';
  if (req.method !== 'GET' || !req.url.startsWith('/bodymap/') || !files.has(file)) {
    unexpected.push([req.method,req.url]);
    res.writeHead(404).end(); return;
  }
  res.setHeader('Cache-Control','no-store');
  res.setHeader('Content-Type',mime[extname(file)] || 'application/octet-stream');
  if (brokenShell && file === 'index.html') return res.end('INVALID_INDEX');
  if (file === target) {
    requests.push(fault);
    if (fault === '503') return res.writeHead(503).end();
    if (fault === 'bad200') return res.end('INVALID_SYNTHETIC_MODEL');
  }
  res.end(files.get(file));
});
const browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH,
  args:noGL ? ['--disable-webgl'] : ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-background-networking']});
try {
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  const url = 'http://127.0.0.1:'+server.address().port+'/bodymap/';
  const ctx = await browser.newContext({viewport:{width:390,height:844},reducedMotion:'reduce',locale:'en-US'});
  const page = await ctx.newPage();
  const errors = [], page3D = [];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{
    if (/^https?:/.test(r.url()) && !r.url().startsWith(url)) unexpected.push(r.url());
    if (/\.glb$|\/assets\/runtime-.*\.js$/.test(r.url())) page3D.push(r.url());
  });
  page.setDefaultTimeout(15000);
  console.log(JSON.stringify({baseline,upgrade,noGL,target,chromium:browser.version(),worker:hash(files.get('sw.js')),model:hash(files.get(model))}));
  const network = async off => { offline = off; await ctx.setOffline(off); };
  const read = () => page.evaluate(() => new Promise((resolve,reject)=>{
    const req = indexedDB.open('bodymap',1);
    req.onerror = () => reject(req.error);
    req.onsuccess = () => {
      const db = req.result;
      const rows = db.transaction('records').objectStore('records').getAll();
      rows.onsuccess = () => { db.close(); resolve(rows.result); };
      rows.onerror = () => reject(rows.error);
    };
  }));
  const reason = noGL ? 'unavailable' : runtime ? 'runtime-error' : 'model-error';
  const failed = 'html[data-records="ready"][data-renderer="' + reason + '"] .retry-3d';
  const live = 'html[data-records="ready"][data-ready="1"]';
  const history = async () => {
    await page.click('[data-t="tab.history"]');
    await page.click('.sheet.in .card[data-kind=episode]');
    await page.getByText('RELAE_SYNTHETIC_37',{exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>typeof window.__bodymap),'undefined');
  };
  await page.goto(url);
  const oldLive = 'html[data-ready="1"]';
  await page.waitForSelector(baseline ? '.status.failed' : upgrade ? oldLive : failed);
  await page.click('[data-t=quick]');
  await page.click('[data-t=details]');
  await page.fill('[data-t-aria="context.activity"]','RELAE_SYNTHETIC_37');
  await page.click('.sheet.in [data-t=save]');
  await page.waitForSelector('.sheet',{state:'detached'});
  const expected = await read();
  assert.equal(expected.length,2);
  assert.ok(expected.some(r=>r.context?.activity === 'RELAE_SYNTHETIC_37'));
  console.log(JSON.stringify({revisionCount:expected.length,recordsDigest:hash(JSON.stringify(expected))}));
  await history();
  if (baseline) {
    await page.waitForFunction(async () => !(await navigator.serviceWorker.getRegistration()));
    assert.ok(requests.length >= 2);
    assert.equal(await page.evaluate(()=>!!navigator.serviceWorker.controller),false);
    await network(true);
    await assert.rejects(page.reload(), /ERR_INTERNET_DISCONNECTED|ERR_FAILED|ERR_EMPTY_RESPONSE/);
    console.log(JSON.stringify({requests,stored:expected.length,worker:false,offlineNavigation:'failed as expected'}));
  } else {
    await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
    const cacheDigest = () => page.evaluate(async()=>{
      const hit = await caches.match('./model/body.glb');
      if (!hit) return null;
      const sha = await crypto.subtle.digest('SHA-256',await hit.arrayBuffer());
      return Array.from(new Uint8Array(sha),x=>x.toString(16).padStart(2,'0')).join('');
    });
    const reload = async selector => {
      const response = await page.reload();
      assert.ok(response.fromServiceWorker());
      await page.waitForSelector(selector);
      assert.deepEqual(await read(), expected);
      assert.equal(await page.evaluate(()=>navigator.onLine),!offline);
    };
    if (upgrade) {
      const old = await page.evaluate(async()=>{
        const [key] = await caches.keys();
        const other = await caches.open('relae-0000000000000000');
        await other.put('/other/index.html',new Response('OTHER'));
        return key;
      });
      // Main has used both legacy and scope-qualified cache names.
      const prefix = 'relae-' + url + '#';
      if (old.startsWith(prefix)) assert.match(old.slice(prefix.length), /^[a-f0-9]{16}$/);
      else assert.match(old, /^relae-[a-f0-9]{16}$/);
      const oldModel = hash(files.get(model));
      assert.equal(await cacheDigest(), oldModel);
      files = build(root);
      const sameModel = oldModel === hash(files.get(model));
      fault = '503';
      const count = requests.length;
      brokenShell = true;
      const update = () => page.evaluate(async()=>{
        const reg = await navigator.serviceWorker.getRegistration();
        await reg.update();
        const worker = reg.installing;
        if (!worker) return 'missing';
        return new Promise(resolve => {
          const done = () => {
            if (['redundant','activated'].includes(worker.state)) resolve(worker.state);
          };
          worker.addEventListener('statechange',done);
          setTimeout(()=>resolve('timeout'),20000);
          done();
        });
      });
      assert.equal(await update(),'redundant');
      assert.ok(await page.evaluate(key=>caches.has(key),old));
      await network(true);
      await reload(oldLive);
      await history();
      brokenShell = false;
      await network(false);
      assert.equal(await update(),'activated');
      assert.equal(await page.evaluate(key=>caches.has(key),old),false);
      assert.equal(await page.evaluate(async()=> (await caches.match('/other/index.html')).text()),'OTHER');
      if (sameModel) {
        assert.equal(requests.length,count);
      } else {
        // The production GLB and the packed preview share a URL, but not bytes.
        assert.ok(requests.length > count);
        assert.equal(await cacheDigest(),null);
        await network(true);
        await reload(failed);
        await history();
        fault = 'ok';
        await network(false);
        await reload(live);
        await history();
      }
      assert.equal(await cacheDigest(),hash(files.get(model)));
      await network(true);
      await reload(live);
      await history();
      console.log(JSON.stringify({updated:hash(files.get('sw.js')),failedUpdate:'previous offline UI retained',
        reusedValidModel:sameModel,requests,otherScope:'untouched',stored:expected.length,pageErrors:errors,unexpected}));
    } else if (noGL) {
      assert.equal(await page.evaluate(()=>!!document.createElement('canvas').getContext('webgl2')),false);
      await network(true);
      await reload(failed);
      await history();
      await network(false);
      await reload(failed);
      await history();
      assert.deepEqual(page3D,[]);
      assert.deepEqual(requests,['503']);
      console.log(JSON.stringify({workerModelRequests:requests,page3D,stored:expected.length,webgl2:false,offlineHistory:true,pageErrors:errors,unexpected}));
    } else if (runtime) {
      assert.ok(requests.length >= 2);
      await network(true);
      await reload(failed);
      await history();
      await reload(failed);
      fault = 'ok';
      await network(false);
      await page.click(failed);
      await page.waitForSelector(live);
      await network(true);
      await reload(live);
      await history();
      console.log(JSON.stringify({requests,stored:expected.length,optionalRuntime:'shell retained, offline rendering after reconnect',pageErrors:errors,unexpected}));
    } else {
      assert.equal(await cacheDigest(),null);
      await network(true);
      await reload(failed);
      await history();
      console.log('503 on first install, offline shell, synthetic history detail and both IndexedDB versions verified');
      fault = 'bad200';
      await network(false);
      await reload(failed);
      assert.equal(await cacheDigest(),null);
      assert.ok(requests.includes('bad200'));
      fault = 'ok';
      await page.click(failed);
      await page.waitForSelector(live);
      assert.equal(await cacheDigest(),hash(files.get(model)));
      assert.deepEqual(await read(),expected);
      await network(true);
      await reload(live);
      await history();
      console.log('Incorrect 200 rejected. Reconnect, retry and offline rendering with pinned GLB verified');
      await page.evaluate(async()=>{
        const key = (await caches.keys()).find(k=>k.startsWith('relae-'));
        await (await caches.open(key)).put('./model/body.glb',new Response('INVALID_CACHE'));
      });
      assert.notEqual(await cacheDigest(),hash(files.get(model)));
      await reload(failed);
      assert.equal(await cacheDigest(),null);
      await history();
      await network(false);
      await reload(live);
      assert.equal(await cacheDigest(),hash(files.get(model)));
      console.log(JSON.stringify({requests,stored:expected.length,poisonedCache:'removed and repopulated',pageErrors:errors,unexpected}));
    }
  }
  assert.deepEqual(unexpected,[]);
  assert.deepEqual(errors,[]);
} finally { await browser.close(); server.closeAllConnections(); server.close(); }
