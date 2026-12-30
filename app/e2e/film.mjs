// README hero.webp and demo.gif, and the link-preview card, filmed from the built app so they cannot drift from the real UI.
// Run after `npm run build` (needs ffmpeg, and Python with Pillow):  node e2e/film.mjs
// FILM_LANG=zh writes only the Chinese README's pair, hero.zh.webp and demo.zh.gif.
import { preview } from "vite";
import { chromium } from "playwright-core";
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const ZH = process.env.FILM_LANG === "zh", LOCALE = ZH ? "zh-CN" : "en-US", tag = ZH ? ".zh" : "";
const L = (en, zh) => (ZH ? zh : en);
const root = new URL("..", import.meta.url).pathname, docs = join(root, "../docs/");
const dir = mkdtempSync(join(tmpdir(), "relae-film-"));
mkdirSync(join(root, "e2e/out"), { recursive: true });
const server = await preview({ root, preview: { port: 4176, host: "127.0.0.1" }, logLevel: "error" });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined, args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: LOCALE })).newPage();
page.setDefaultTimeout(60000);
// The film steps the clock itself: software WebGL is slow, and real time would drop most frames.
await page.addInitScript(() => {
  const real = performance.now.bind(performance); let held = null;
  performance.now = () => held ?? real();
  window.__hold = () => { held = real(); }; window.__step = (ms) => { held += ms; };
});
await page.goto(server.resolvedUrls.local[0] + "?e2e");
await page.waitForSelector("html[data-ready='1']");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await sleep(1500);
const paint = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
let n = 0;
const list = [];
const frame = async (ms) => {
  const f = join(dir, `f${String(n++).padStart(3, "0")}.png`);
  await paint(); await page.screenshot({ path: f }); list.push([f, ms / 1000]);
};
const run = async (frames, step = 80) => { for (let i = 0; i < frames; i++) { await page.evaluate((s) => window.__step(s), step); await frame(80); } };
await page.evaluate(() => window.__hold());

// 1. turn the body once
await frame(700);
const start = await page.evaluate(() => { const v = window.__bodymap.viewer; return Math.atan2(v.camera.position.x - v.controls.target.x, v.camera.position.z - v.controls.target.z); });
for (let i = 1; i <= 24; i++) { await page.evaluate((a) => window.__bodymap.faceAzimuth(a), start + (i / 24) * Math.PI * 2); await frame(80); }
copyFileSync(join(dir, "f000.png"), join(dir, "home.png"));
// 2. mark the left shoulder, and move in on it
const p = await page.evaluate(() => window.__bodymap.screenOf(0.166, 1.367, 0.024));
await page.touchscreen.tap(p.x, p.y); await sleep(500); await run(10);
await page.locator(".focus-mark").click(); await run(11);
list.at(-1)[1] = 1.1;
// 3. what is underneath: muscle, then bone
await page.locator('[data-layer="muscle"]').click(); await sleep(400); await run(8); list.at(-1)[1] = 1.4;
copyFileSync(list.at(-1)[0], join(dir, "muscle.png"));
// 4. the page a clinician reads, with the sample records
const tmp = join(root, "e2e/out/_film.json");
writeFileSync(tmp, JSON.stringify({ format: "bodymap-backup", schema_version: "1.0", exported_at: "x", records: JSON.parse(readFileSync(join(root, "../core/fixtures/sample_records.json"))) }));
await page.locator('.tab[data-t="tab.more"]').click(); await sleep(600);
await page.locator(".sheet.in .hidden-file").setInputFiles(tmp); await sleep(4000);
await page.locator('.sheet.in [data-t="export.doctor"]').click(); await sleep(3000);
await frame(2600);

const concat = join(dir, "list.txt");
writeFileSync(concat, list.map(([f, d]) => `file '${f}'\nduration ${d}`).join("\n") + `\nfile '${list.at(-1)[0]}'\n`);
execFileSync("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", concat, "-vf",
  "scale=360:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=160:stats_mode=full[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle", "-fps_mode", "vfr", "-loop", "0", join(docs, `demo${tag}.gif`)]);

// The wide film at the top of the README. Everything on the left is the running app; only its panels are hidden and the words added.
const wide = await (await browser.newContext({ viewport: { width: 1200, height: 600 }, deviceScaleFactor: 1, locale: LOCALE })).newPage();
wide.setDefaultTimeout(60000);
await wide.addInitScript(() => {
  const real = performance.now.bind(performance); let held = null;
  performance.now = () => held ?? real();
  window.__hold = () => { held = real(); }; window.__step = (ms) => { held += ms; };
});
await wide.goto(server.resolvedUrls.local[0] + "?e2e");
await wide.waitForSelector("html[data-ready='1']"); await sleep(1500);
await wide.addStyleTag({ content: `
.top,.dock,.view-dock,.finishes,.compact,.recovery{opacity:0!important}
#film{position:fixed;inset:0;z-index:99;pointer-events:none;font-family:Inter,"Helvetica Neue",Arial,"Noto Sans CJK SC","PingFang SC",sans-serif;color:#f5faff}
#film .k{position:absolute;left:640px;top:64px;color:#88ebe8;font-weight:600;font-size:15px;letter-spacing:.34em}
#film .say{position:absolute;left:640px;top:0;width:520px;height:600px;display:flex;flex-direction:column;justify-content:center}
#film .big{font-size:66px;line-height:1.04;letter-spacing:-.035em;font-weight:600}
#film .sub{margin:22px 0 0 2px;width:470px;font-size:23px;line-height:1.45;color:#b6c9de}
#film .foot{position:absolute;left:642px;bottom:60px;font-size:15px;color:#8fa6c0}
#film .page{position:absolute;left:150px;top:46px;width:330px;height:620px;object-fit:cover;object-position:top;border-radius:22px;box-shadow:0 30px 80px #000b}` });
await wide.evaluate((foot) => {
  const e = document.createElement("div"); e.id = "film";
  e.innerHTML = '<div class="k">RELAE</div><div class="say"><div class="big"></div><div class="sub"></div></div><div class="foot"></div>';
  e.querySelector(".foot").textContent = foot;
  document.body.append(e);
}, L("Open source. No account. Nothing leaves your device.", "开源。无需注册。记录不离开你的设备。"));
const say = (big, sub) => wide.evaluate(([b, c]) => { document.querySelector("#film .big").textContent = b; document.querySelector("#film .sub").textContent = c; }, [big, sub]);
const shots = [];
const cut = async (ms) => {
  await wide.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  const f = join(dir, `w${String(shots.length).padStart(3, "0")}.png`); await wide.screenshot({ path: f }); shots.push([f, ms]);
};
const roll = async (frames, last, step = 80) => { for (let i = 0; i < frames; i++) { await wide.evaluate((x) => window.__step(x), step); await cut(80); } shots.at(-1)[1] = last; };
const layer = (name) => wide.evaluate((x) => document.querySelector(`[data-layer="${x}"]`).click(), name);
await wide.evaluate(() => window.__hold());
await say(L("Where does it hurt?", "哪里疼？"), L("The first thing a doctor asks. The hardest thing to put into words.", "医生问的第一句话，也是最难说清的一句。"));
await cut(1300);
const w0 = await wide.evaluate(() => { const v = window.__bodymap.viewer; return Math.atan2(v.camera.position.x - v.controls.target.x, v.camera.position.z - v.controls.target.z); });
for (let i = 1; i <= 26; i++) { await wide.evaluate((x) => window.__bodymap.faceAzimuth(x), w0 + (i / 26) * Math.PI * 2); await cut(80); }
await say(L("Just point.", "指给它看。"), L("Turn the body. Tap the spot.", "转动人体，点一下那个位置。"));
const q = await wide.evaluate(() => window.__bodymap.screenOf(0.166, 1.367, 0.024));
await wide.evaluate(({ x, y }) => { document.querySelector("#film").style.display = "none"; }, q);
await wide.mouse.click(q.x, q.y); await sleep(500);
await wide.evaluate(() => { document.querySelector("#film").style.display = ""; });
await roll(9, 900);
await wide.evaluate(() => document.querySelector(".focus-mark").click()); await roll(11, 900);
await say(L("Down to the muscle.", "直到肌肉。"), L("The mark stays on the same spot, layer by layer.", "一层层往里看，标记还在原处。")); await layer("muscle"); await sleep(400); await roll(8, 1300);
await say(L("Down to the bone.", "直到骨骼。"), L("418 named parts, left and right.", "418 个有名字的部位，左右分明。")); await layer("bone"); await layer("muscle"); await sleep(400); await roll(8, 1300);
await wide.evaluate((src) => { const i = new Image(); i.className = "page"; i.src = src; document.querySelector("#film").append(i); return i.decode(); }, "data:image/png;base64," + readFileSync(list.at(-1)[0]).toString("base64"));
await say(L("Hand over one page.", "递上一页就够了。"), L("In the order clinicians are trained to read.", "按医生问诊的顺序排好。")); await cut(2600);
const seq = join(dir, "wide.txt");
writeFileSync(seq, shots.map(([f, d]) => `${f}\t${d}`).join("\n"));
execFileSync("python3", ["-c", `
import sys
from PIL import Image
rows=[l.split("\\t") for l in open(sys.argv[1]).read().splitlines()]
im=[Image.open(f).convert("RGB") for f,_ in rows]
im[0].save(sys.argv[2],save_all=True,append_images=im[1:],duration=[int(d) for _,d in rows],loop=0,quality=78,method=4)
`, seq, join(docs, `hero${tag}.webp`)]);

if (ZH) { await browser.close(); await new Promise((r) => server.httpServer.close(r)); console.log(`wrote docs/hero.zh.webp, docs/demo.zh.gif (${list.length} frames)`); process.exit(); }
// Link preview card (GitHub social preview and og:image), 1280 x 640
const img = (f) => "data:image/png;base64," + readFileSync(join(dir, f)).toString("base64");
const card = await browser.newPage({ viewport: { width: 1280, height: 640 } });
await card.setContent(`<style>
body{margin:0;width:1280px;height:640px;overflow:hidden;position:relative;background:radial-gradient(circle at 78% 45%,#17355c,#0b1c33 45%,#0c0f24);font-family:Inter,"Helvetica Neue",Arial,sans-serif;color:#f5faff}
.t{position:absolute;left:84px;top:142px;width:570px}.k{color:#88ebe8;font:600 19px Inter,Arial;letter-spacing:.3em}
h1{font-size:68px;line-height:1.08;letter-spacing:-.025em;font-weight:600;margin:22px 0 22px}p{font-size:26px;line-height:1.45;color:#b6c9de;margin:0}
img{position:absolute;width:300px;border-radius:30px;box-shadow:0 0 0 1px #ffffff26,0 24px 60px #0009}</style>
<div class="t"><div class="k">RELAE</div><h1>Where does it hurt?</h1><p>Point to it on a 3D body. Hand your doctor one page. Open source, and nothing leaves your device.</p></div>
<img src="${img("home.png")}" style="left:710px;top:44px"><img src="${img("muscle.png")}" style="left:930px;top:120px">`);
await card.waitForLoadState("load"); await card.screenshot({ path: join(docs, "social-preview.png") });
copyFileSync(join(docs, "social-preview.png"), join(root, "public/og.png"));
await browser.close(); await new Promise((r) => server.httpServer.close(r));
console.log(`wrote docs/demo.gif (${list.length} frames), docs/social-preview.png, app/public/og.png`);
