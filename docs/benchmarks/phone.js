// Only loaded by the benchmark server. No records or results leave the browser.
const panel = document.createElement("div");
panel.style.cssText = "position:fixed;inset:12% 6% auto;z-index:2147483647;background:#132236;color:white;padding:16px;border-radius:14px;font:16px system-ui";
const button = document.createElement("button");
button.style.cssText = "width:100%;padding:18px;touch-action:none;background:#e8dac1;color:#142333";
panel.append(button);
document.body.append(panel);
const label = text => button.textContent = text;
let invalid = false;
function fail(reason) {
  invalid = true;
  label("INVALID · " + reason);
  button.disabled = true;
}
function stats(ms) {
  if (!ms.length || ms.some(x => !Number.isFinite(x) || x <= 0)) throw Error("timing");
  const x = [...ms].sort((a,b) => a-b), n = x.length;
  return {ms, n, median:(x[Math.floor((n-1)/2)]+x[Math.floor(n/2)])/2, p95:x[Math.ceil(.95*n)-1]};
}
async function run() {
  label("Loading model…");
  const start = performance.now();
  while(document.documentElement.dataset.ready !== "1" || window.__bodymap?.viewer?.tween) {
    if(performance.now()-start > 90000) throw Error("model timeout");
    await new Promise(resolve => setTimeout(resolve,100));
  }
  const api = window.__bodymap, v = api?.viewer, m = v?.model;
  if(m?.modelVersion !== "z-anatomy-2024-v1" || api.records().length || navigator.serviceWorker?.controller)
    throw Error("use fresh profile and loaded 3D");
  const r = v.renderer, gl = r.getContext(), original = r.render;
  const size = () => [innerWidth, innerHeight, devicePixelRatio, gl.drawingBufferWidth, gl.drawingBufferHeight];
  const result = {...meta, ua:navigator.userAgent, size:size(), antialias:gl.getContextAttributes().antialias,
    reducedMotion:true, version:m.modelVersion, layers:{}};
  const hidden = () => { if(document.hidden) fail("background"); };
  document.addEventListener("visibilitychange", hidden);
  v.setReducedMotion(true);
  v.controls.target.set(0,.93,0);
  v.camera.position.set(0,.93,5);
  v.camera.fov = 28;
  v.camera.updateProjectionMatrix();
  function check() {
    if(invalid || document.hidden || gl.isContextLost() || String(size()) !== String(result.size)
       || api.records().length) throw Error("interrupted, resized or records present");
  }
  let pending;
  r.render = function(scene, camera) {
    const value = original.call(this, scene, camera);
    if(pending && scene === v.scene && camera === v.camera) {
      const done = pending;
      pending = null;
      done(performance.now(), r.info.render.calls);
    }
    return value;
  };
  function turn(angle) {
    return new Promise((resolve,reject) => {
      const timer = setTimeout(() => reject(Error("render timeout")), 5000);
      pending = (time,calls) => {
        clearTimeout(timer);
        if(!calls) reject(Error("empty frame"));
        else resolve({time,calls});
      };
      v.faceAzimuth(angle);
    });
  }
  try {
    for(const layer of ["skin","muscle","bone"]) {
      check();
      label(layer + " · orbit");
      v.setLayer(layer,true);
      for(const k of m.layers.keys()) if(k!==layer) v.setLayer(k,false);
      const visible = [];
      m.root.traverseVisible(o => { if(o.isMesh) visible.push(o); });
      const meshes = m.layers.get(layer);
      if(!visible.length || meshes.length !== visible.length || !meshes.every(x=>visible.includes(x)))
        throw Error("layer mismatch");
      for(let i=0;i<20;i++) await turn(-.01*i);
      const first = await turn(0), frames = [], taps = [];
      let now = first.time;
      do {
        const next = await turn(2*Math.PI*(now-first.time)/8000);
        frames.push(next.time-now);
        now = next.time;
      } while(now-first.time < 8000);
      if(frames.length < 30) throw Error("insufficient samples");
      check();
      for(let i=0;i<10;i++) {
        label(layer + " · Tap to rotate " + (i+1) + "/10");
        await new Promise((resolve,reject) => {
          button.onpointerdown = async e => {
            if(!e.isTrusted || !e.isPrimary || e.button !== 0 || e.pointerType !== "touch") return;
            button.onpointerdown = null;
            try {
              check();
              const frame = await turn(i%2 ? -.6 : .6);
              taps.push(frame.time-e.timeStamp);
              resolve();
            } catch(err) { reject(err); }
          };
        });
      }
      check();
      result.layers[layer] = {meshes:meshes.length, sceneCalls:first.calls, frames:stats(frames),
        submittedFPS:frames.length*1000/(now-first.time), pointerToSubmission:stats(taps)};
    }
  } finally {
    r.render = original;
    document.removeEventListener("visibilitychange",hidden);
  }
  check();
  const link = document.createElement("a");
  link.download = "trial-"+meta.revision.slice(0,8)+".json";
  link.href = URL.createObjectURL(new Blob([JSON.stringify(result,null,2)], {type:"application/json"}));
  link.textContent = "Save " + link.download;
  link.style.color = "white";
  panel.replaceChildren(link);
}
run().catch(e=>fail(e.message));
