// Which body model the app loads. body.glb / body.parts.json come from assets/model/export_zanatomy.py (Z-Anatomy,
// CC BY-SA 4.0). The placeholder stays in public/model/ and is one line away.
const base = import.meta.env.BASE_URL;
// export const MODEL = { url: `${base}model/placeholder.glb`, parts: `${base}model/placeholder.parts.json`, placeholder: true };
export const MODEL = { url: `${base}model/body.glb`, parts: `${base}model/body.parts.json`, placeholder: false };

// Single-file distribution only. Hosted builds must always use their own assets.
function embedded(id:string,type:string) {
  const node=document.getElementById(id);
  if(!node) return null;
  const bytes=Uint8Array.from(atob(node.textContent||""),c=>c.charCodeAt(0));
  node.remove();
  return URL.createObjectURL(new Blob([bytes],{type}));
}
if(typeof location!=="undefined" && location.protocol==="file:"){
  MODEL.url=embedded("embedded-body","model/gltf-binary") ?? MODEL.url;
  MODEL.parts=embedded("embedded-labels","application/json") ?? MODEL.parts;
}
