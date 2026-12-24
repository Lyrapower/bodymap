"""Compare two built app directories without changing either build."""
import hashlib, json, os, platform, subprocess, sys, threading
from pathlib import Path
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from playwright.sync_api import sync_playwright

old, new = [Path(x).resolve() for x in sys.argv[1:]]
names = ['body.glb', 'body.parts.json']
def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()

def run(browser, app, native=False):
    dist = app / 'dist'
    model = dist / 'model' if native else new / 'public/model'
    class Handler(SimpleHTTPRequestHandler):
        def __init__(self, *args):
            super().__init__(*args, directory=str(dist))
        def translate_path(self, path):
            if path in ['/model/'+n for n in names]:
                return str(model / path.split('/')[-1])
            return super().translate_path(path)
        def log_message(self,*args):
            pass
    with ThreadingHTTPServer(('127.0.0.1',0),Handler) as server:
        threading.Thread(target=server.serve_forever,daemon=True).start()
        page=browser.new_page(viewport=dict(width=390,height=844),device_scale_factor=1,
                              reduced_motion='reduce',service_workers='block')
        page.on('pageerror', lambda e: print(str(e),file=sys.stderr))
        try:
            with page.expect_response(lambda r:r.url.endswith('/model/body.glb'),timeout=90000) as response:
                page.goto('http://127.0.0.1:%d/?e2e'%server.server_port)
            if hashlib.sha256(response.value.body()).hexdigest()!=digest(model/names[0]):
                raise ValueError('wrong model')
            page.wait_for_function("document.documentElement.dataset.ready==='1' && !window.__bodymap.viewer.tween",timeout=120000)
            result=page.evaluate("""async () => {
              const api=window.__bodymap, v=api.viewer, m=v.model, r=v.renderer;
              const gl=r.getContext(), ext=gl.getExtension('WEBGL_debug_renderer_info');
              if(m.modelVersion!=='z-anatomy-2024-v1'||api.records().length) throw Error('unexpected fixture');
              const rows={};
              for(const layer of ['skin','muscle','bone']){
                v.setLayer(layer,true);
                for(const key of m.layers.keys()) if(key!==layer)v.setLayer(key,false);
                const calls=[];
                for(let i=0;i<7;i++){
                  await new Promise(requestAnimationFrame);
                  v.camera.position.set(0,.93,8.95); v.camera.quaternion.identity();
                  v.camera.fov=28; v.camera.updateProjectionMatrix();
                  r.render(v.scene,v.camera);
                  if(i>=2)calls.push(api.drawCalls?api.drawCalls():r.info.render.calls);
                }
                const visible=[];
                m.root.traverseVisible(o=>{if(o.isMesh)visible.push(o)});
                const meshes=m.layers.get(layer);
                if(!calls[0]||new Set(calls).size!==1||gl.isContextLost()||!meshes.length||
                   meshes.length!==visible.length||!meshes.every(o=>visible.includes(o)))throw Error('invalid '+layer);
                rows[layer]={bodyMeshes:meshes.length,sceneCalls:calls};
              }
              return {rows,hook:!!api.drawCalls,version:m.modelVersion,parts:m.parts.length,
                gpu:ext?gl.getParameter(ext.UNMASKED_RENDERER_WEBGL):gl.getParameter(gl.RENDERER),
                antialias:gl.getContextAttributes().antialias,buffer:[gl.drawingBufferWidth,gl.drawingBufferHeight],
                pose:[...v.camera.position.toArray(),...v.camera.quaternion.toArray(),v.camera.fov]};
            }""")
            result.update(revision=subprocess.check_output(['git','rev-parse','HEAD'],cwd=app,text=True).strip(),
                          native=native,sha256={n:digest(model/n) for n in names})
            print(json.dumps(result),file=sys.stderr)
            return result
        finally:
            page.close()
            server.shutdown()

with sync_playwright() as p:
    b=p.chromium.launch(executable_path=os.getenv('CHROMIUM_PATH'),args=['--use-angle=swiftshader','--enable-unsafe-swiftshader'])
    runs=[run(b,old),run(b,new),run(b,new,True)]
    for key in ('pose','buffer','gpu','antialias','parts'):
        if runs[0][key]!=runs[1][key]: raise ValueError('different '+key)
    print(json.dumps(dict(os=platform.platform(),chromium=b.version,runs=runs),indent=2))
    b.close()
