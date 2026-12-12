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
import {Vector3} from 'three';
import {refineSkin} from '../src/body/refine.ts';
const meshes=await read('dist',true);
const base=meshes.find(m=>m.geometry.attributes.position.count===30018).geometry;
const ends=new Uint32Array(base.index.count/3);
const refined=refineSkin(base,ends);
assert.equal(refineSkin(refined),refined);
const p=refined.attributes.position;
assert.deepEqual(p.array.subarray(0,base.attributes.position.array.length),base.attributes.position.array);
assert.deepEqual(refineSkin(base).index.array,refined.index.array);
function face(g,j) {
  const at=k=>new Vector3().fromBufferAttribute(p,g.index.array[j+k]);
  const a=at(0);
  return at(1).sub(a).cross(at(2).sub(a));
}
const edges=g=>{
  const counts=new Map();
  for(let j=0;j<g.index.count;j+=3)for(let k=0;k<3;k++){
    const a=g.index.array[j+k], b=g.index.array[j+(k+1)%3];
    const id=Math.min(a,b)*65536+Math.max(a,b);
    counts.set(id,(counts.get(id)||0)+1);
  }
  return [...counts.values()].filter(n=>n!==2).length;
};
let bad=0, cursor=0;
for(const [i,end] of ends.entries()){
  const parent=face(base,i*3);
  assert(end>cursor && end<=cursor+12);
  for(;cursor<end;cursor+=3) if(!(parent.dot(face(refined,cursor))>0)){bad++;console.log(i,parent.length(),base.index.array.slice(3*i,3*i+3),refined.index.array.slice(cursor,cursor+3))}
}
assert.equal(cursor,refined.index.count);
console.log({bad,originalBoundary:edges(base),refinedBoundary:edges(refined)});
assert.equal(bad,0);
assert.equal(edges(base),edges(refined));
