// Run after build. Compare the deployed asset with the original via Three's
// actual GLTFLoader. Fail if a triangle corner, its part, or its frame moves.
import { readFileSync } from "node:fs";
import { strict as assert } from "node:assert";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
const read = async (folder,decoder) => {
  const glb = readFileSync(folder+"/model/body.glb");
  const loader = new GLTFLoader();
  if (decoder) loader.setMeshoptDecoder(MeshoptDecoder);
  const {scene} = await loader.parseAsync(glb.buffer.slice(glb.byteOffset,glb.byteOffset+glb.length),"");
  scene.updateMatrixWorld(true);
  const entries = [];
  scene.traverse(n=>{ if(n.isMesh) entries.push(n) });
  return entries;
};
await assert.rejects(read("dist",false),/MeshoptDecoder/);
const original = await read("public",false), current = await read("dist",true);
assert.equal(original.length,current.length);
let corners = 0;
for (const [i, a] of original.entries()) {
  const b = current[i];
  assert.equal(a.userData.name,b.userData.name);
  assert.equal(a.parent.name,b.parent.name);
  assert(a.matrixWorld.equals(b.matrixWorld));
  const g = a.geometry, h = b.geometry;
  const count = g.index?.count ?? g.attributes.position.count;
  assert.equal(count,h.index?.count ?? h.attributes.position.count);
  for (let j=0;j<count;j++) {
    const from=g.index?.getX(j) ?? j, to=h.index?.getX(j) ?? j;
    for (let k=0;k<3;k++) {
      assert.equal(g.attributes.position.getComponent(from,k),h.attributes.position.getComponent(to,k));
      assert(Number.isFinite(h.attributes.normal.getComponent(to,k)));
    }
  }
  corners += count;
}
console.log('Decoder negative control, frames and corners verified:',current.length,'meshes,',corners,'corners');
