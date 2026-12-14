// Run from app/ after a production build. No query hooks. SW is tested separately.
import { preview } from 'vite';
import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import ui from '../../core/i18n/ui.json' with { type: 'json' };
import messages from '../src/i18n/ui.pending.json' with { type: 'json' };

const out = process.env.OUT;
if (out) mkdirSync(out, {recursive: true});
const when = new Date(Date.now() - 86400000).toISOString().slice(0,19)+'+00:00';
const row = {schema_version:'1.0', kind:'episode', id:'00000000-0000-4000-8000-000000000084',
  created_at:when, started_at:when, note:'Synthetic 084 <b>fixture</b>', model_version:'synthetic-v1',
  marks:[{shape:'point', intensity:6, location:{part_id:'deltoid', side:'left', depth:'muscle', local:[.2,.4,.8]}}]};
const fixture = {format:'bodymap-backup', schema_version:'1.0', exported_at:when, records:[row]};
const server = await preview({preview:{host:'127.0.0.1', port:0}});
const url = server.resolvedUrls.local[0];
const args = ['--disable-webgl'];
let browser;

async function exercise(locale, fallback = false) {
  const name = 'records-' + locale + (fallback ? '-ls' : '-idb');
  const t = k => (ui[k] ?? messages[k])[locale.slice(0,2)];
  const c = await browser.newContext({locale, viewport:{width:390,height:844}, hasTouch:true,
    isMobile:true, reducedMotion:'reduce', serviceWorkers:'block', acceptDownloads:true});
  // One isolated case removes the IDB API only. WebGL is disabled by Chromium itself.
  if (fallback) await c.addInitScript(() => Object.defineProperty(window, 'indexedDB', {value:undefined}));
  const r = {name, browser:browser.version(), args, fallback, steps:[], requests:[], external:[], errors:[], consoleErrors:[]};
  const p = await c.newPage();
  p.setDefaultTimeout(8000);
  p.on('pageerror', e => r.errors.push(e.message));
  p.on('console', m => { if (m.type()==='error') r.consoleErrors.push(m.text().slice(0,180)) });
  await c.route('**/*', route => {
    const u = new URL(route.request().url());
    if (u.origin !== new URL(url).origin) { r.external.push(u.origin); return route.abort(); }
    r.requests.push(u.pathname);
    return route.continue();
  });
  const at = s => p.locator(s);
  const button = k => at(`button[data-t="${k}"]:not(.sheet:not(.in) *)`);
  const tab = k => button('tab.'+k).tap();
  const shot = async label => { if (out) await p.screenshot({path:`${out}/${name}-${label}.png`,animations:'disabled'}) };
  const ready = async () => {
    await at('html[data-records=ready][data-renderer=unavailable]').waitFor();
    assert.equal(await at('html[data-ready="1"]').count(), 0);
    assert.equal(await at('.flip:visible:enabled,[data-layer]:visible:enabled,[data-finish]:visible:enabled').count(), 0);
    assert.equal(await at('.retry-3d').innerText(),t('body.retry'));
    assert.equal(await at('.status').innerText(),t('body.unavailable'));
  };
  const load = async (buffer, expected) => {
    const [chooser] = await Promise.all([p.waitForEvent('filechooser'), button('import.backup').tap()]);
    await chooser.setFiles({name:'synthetic.json', mimeType:'application/json', buffer});
    await at('.toast.in').filter({hasText:expected}).waitFor();
    assert.equal(await at('.toast.in').innerText(), expected);
  };
  const download = async () => {
    const [file] = await Promise.all([p.waitForEvent('download'), button('export.backup').tap()]);
    assert.match(file.suggestedFilename(), /^bodymap-backup-\d{4}-\d{2}-\d{2}\.json$/);
    const bytes = readFileSync(await file.path()), data = JSON.parse(bytes);
    assert.equal(data.format,fixture.format);
    assert.equal(data.schema_version,'1.0');
    assert.equal(data.locale,locale.slice(0,2));
    return {bytes, records:data.records};
  };
  try {
    await p.goto(url);
    await ready();
    r.probe = await p.evaluate(() => ({hook:typeof window.__bodymap, webgl2:!!document.createElement('canvas').getContext('webgl2')}));
    assert.deepEqual(r.probe,{hook:'undefined',webgl2:false});
    assert.equal(await button('tab.history').innerText(),t('tab.history'));
    await shot('home');
    await at('.retry-3d').tap();
    await ready();
    await button('tab.history.open').tap();
    await p.getByText(t('history.empty'),{exact:true}).waitFor();
    await tab('map');
    await button('quick').tap();
    await button('new_record').tap();
    await tab('more');
    await load(Buffer.from(JSON.stringify(fixture)), t('backup.imported')+' 1');
    await tab('history');
    await at(`.sheet.in .card[data-id="${row.id}"]`).tap();
    const detail = at('.sheet.in .detail');
    await detail.getByText(row.note,{exact:true}).waitFor();
    assert.ok(await button('on_body').isDisabled());
    assert.ok((await detail.innerText()).includes(t('intensity')+' 6'));
    await button('edit').tap();
    await p.getByLabel(t('context.activity'),{exact:true}).fill('Synthetic edit 084');
    await button('save').tap();
    await at('.toast.in').filter({hasText:t('saved')}).waitFor();
    r.steps.push('localized unavailable state, retry, open history CTA, empty history, quick entry, file import, literal markup, disabled body action, edit');
    await p.reload();
    await ready();
    await tab('history');
    await at('.sheet.in .hist').waitFor();
    assert.equal(await at('.hist .card').count(),2);
    await tab('timeline');
    const dot = at('.sheet.in svg.tl .dot');
    await dot.tap();
    await detail.getByText('Synthetic edit 084',{exact:true}).waitFor();
    assert.ok(await button('on_body').isDisabled());
    await shot('edited');
    r.steps.push('reload, two effective records, one timeline point opens edited detail');
    for (const mode of ['doctor','self']) {
      await tab('more');
      await button('export.'+mode).tap();
      const doc = at('.sheet.in .print-doc');
      await doc.waitFor();
      assert.equal(await doc.locator('img,.figures').count(),0);
      assert.equal(await doc.locator('header h2').innerText(),t('export.'+mode));
      assert.ok((await doc.innerText()).includes(t('footer.record_only')));
      assert.ok((await doc.locator('li').first().innerText()).includes(locale==='zh-CN' ? '左三角肌' : 'Left Deltoid'));
      if (mode==='doctor') assert.equal(await doc.locator('[data-sec]').count(),10);
      else {
        const point=doc.locator('svg.tl .dot');
        assert.equal(await point.count(),1);
        assert.ok(await point.evaluate(dot=>{
          const box=dot.getBoundingClientRect(), view=dot.closest('.tl-scroll').getBoundingClientRect();
          return box.width>0 && box.left>=view.left && box.right<=view.right;
        }));
      }
      await shot(mode);
      r.steps.push(mode+' print preview with site and no figures');
    }
    await tab('more');
    const {bytes, records} = await download();
    assert.equal(records.length,3);
    assert.deepEqual(records.find(x=>x.id===row.id),row);
    const revision = records.find(x=>x.supersedes===row.id);
    assert.equal(revision.context.activity, 'Synthetic edit 084');
    assert.deepEqual(revision.marks, row.marks);
    const quick = records.find(x=>x.id!==row.id && x.id!==revision.id);
    assert.deepEqual(quick.marks,[]);
    const local = await p.evaluate(() => JSON.parse(localStorage.getItem('bodymap.records')));
    assert.deepEqual(local, fallback ? records : null);
    const skipped = n => ' · '+n+' '+t('backup.skipped');
    await load(bytes, t('backup.imported')+' 0'+skipped(3));
    await load(Buffer.from('{bad'), t('backup.bad'));
    assert.deepEqual((await download()).records,records);
    r.steps.push('download, original + revision intact, three duplicates skipped, malformed JSON rejected');
    await tab('history');
    for (const accept of [false,true]) {
      await at(`.sheet.in .card[data-id="${revision.id}"]`).tap();
      let prompt;
      p.once('dialog',d => { prompt=d.message(); return accept ? d.accept() : d.dismiss() });
      await button('delete').tap();
      assert.equal(prompt,t('delete.confirm'));
      if (!accept) {
        assert.ok(await detail.isVisible());
        await tab('more');
        assert.deepEqual((await download()).records,records);
        await tab('history');
      }
    }
    await detail.waitFor({state:'hidden'});
    await p.reload();
    await ready();
    await tab('more');
    assert.deepEqual((await download()).records,[quick]);
    await load(bytes, t('backup.imported')+' 2'+skipped(1));
    await p.reload();
    await ready();
    await tab('more');
    const sorted = list => list.toSorted((a,b)=>a.id.localeCompare(b.id));
    assert.deepEqual(sorted((await download()).records),sorted(records));
    r.steps.push('cancel and confirm deletion, unrelated record survives, full restore across reload');
    assert.deepEqual(r.errors,[]);
    assert.deepEqual(r.consoleErrors,[]);
    assert.deepEqual(r.external,[]);
    assert.deepEqual(r.requests.filter(path=>/\.glb$|\/assets\/runtime-.*\.js$/i.test(path)),[]);
    r.steps.push('no GLB, 3D runtime, external requests, page errors or console errors');
  } catch(e) {
    r.failure = e.message;
    await shot('failure').catch(()=>{});
    throw e;
  } finally {
    await c.close();
    const log = JSON.stringify(r,null,2);
    if (out) writeFileSync(out+'/'+name+'.json', log+'\n');
    console.log(log);
  }
}
try {
  browser = await chromium.launch({executablePath:process.env.CHROMIUM_PATH, args});
  await exercise('en-US');
  await exercise('zh-CN');
  await exercise('en-US',true);
} finally { await browser?.close(); server.httpServer.close() }
