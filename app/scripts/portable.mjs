// npm run build first. Keep this outside dist to avoid caching the model twice.
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
import {build} from 'vite';

// Inline the optional runtime only for file:// distribution. Use the same
// build for both inline assets and HTML to avoid mixing different source revisions.
const built=await build({logLevel:'error',build:{write:false,rolldownOptions:{output:{codeSplitting:false}}}});
const outputs=[built].flat().flatMap(b=>b.output);
const chunks=outputs.filter(f=>f.type==='chunk');
assert.equal(chunks.length,1);
const js=chunks[0].code;
let html=String(outputs.find(f=>f.fileName==='index.html').source);
const css=String(outputs.find(f=>f.fileName.endsWith('.css')).source);
assert(!/<\/script/i.test(js) && !/<\/style/i.test(css));
const embed=(id,file)=>'<script type="application/octet-stream" id="'+id+'">'+
  readFileSync('dist/model/'+file).toString('base64')+'</script>';
html=html.replace(/<script type="module" crossorigin[^>]+><\/script>/,'')
  // One file on disk: no install manifest, no icon files next to it.
  .replace(/<link rel="(?:icon|apple-touch-icon|manifest)"[^>]*>\s*/g,'')
  .replace(/<link rel="stylesheet" crossorigin[^>]+>/,()=>'<style>'+css+'</style>')
  .replace('</head>',`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; connect-src blob: data:; script-src 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; img-src data: blob:; base-uri 'none'; form-action 'none'"></head>`)
  .replace('</body>',()=>embed('embedded-body','body.glb')+embed('embedded-labels','body.parts.json')+
    '<script type="module">'+js+'</script></body>');
assert(!/<link rel="(?:icon|apple-touch-icon|manifest)"/.test(html));
writeFileSync('RELAE.html',html);
