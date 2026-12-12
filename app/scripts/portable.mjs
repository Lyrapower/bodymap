// npm run build first. Keep this outside dist to avoid caching the model twice.
import {readFileSync,writeFileSync} from 'node:fs';
import assert from 'node:assert/strict';
let html=readFileSync('dist/index.html','utf8');
const js=readFileSync('dist/'+html.match(/src="\.\/(assets\/[^"]+\.js)"/)[1],'utf8');
const css=readFileSync('dist/'+html.match(/href="\.\/(assets\/[^"]+\.css)"/)[1],'utf8');
assert(!/<\/script/i.test(js) && !/<\/style/i.test(css));
const embed=(id,file)=>'<script type="application/octet-stream" id="'+id+'">'+
  readFileSync('dist/model/'+file).toString('base64')+'</script>';
html=html.replace(/<script type="module" crossorigin[^>]+><\/script>/,'')
  .replace(/<link rel="stylesheet" crossorigin[^>]+>/,()=>'<style>'+css+'</style>')
  .replace('</head>',`<meta http-equiv="Content-Security-Policy" content="default-src 'none'; connect-src blob: data:; script-src 'unsafe-inline' 'wasm-unsafe-eval'; style-src 'unsafe-inline'; img-src data: blob:; base-uri 'none'; form-action 'none'"></head>`)
  .replace('</body>',()=>embed('embedded-body','body.glb')+embed('embedded-labels','body.parts.json')+
    '<script type="module">'+js+'</script></body>');
writeFileSync('RELAE.html',html);
