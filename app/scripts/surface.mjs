import assert from "node:assert/strict";
import { BufferGeometry, Float32BufferAttribute, BufferAttribute } from "three";

// Only weld bit-identical skin positions. Preserve triangle order, winding,
// part frames and silhouette; remove the flat-shaded export's split normals.
export function smoothSurface(doc, binary) {
  const skin = doc.nodes.find(n => n.name === "Skin" && n.mesh != null);
  assert(skin, "Review the skin mapping for this export");
  const [p] = doc.meshes[skin.mesh].primitives;
  assert.deepEqual(Object.keys(p.attributes).sort(), ["NORMAL","POSITION"]);
  const [pos,norm,idx] = [p.attributes.POSITION,p.attributes.NORMAL,p.indices].map(i => doc.accessors[i]);
  assert(pos.componentType === 5126 && norm.componentType === 5126 && idx.componentType === 5125);
  function read(a, Type, width) {
    const view = doc.bufferViews[a.bufferView];
    assert(!a.byteOffset && !view.byteStride && view.byteLength === a.count*width*4);
    return new Type(binary.buffer,binary.byteOffset+(view.byteOffset??0),a.count*width);
  }
  const xyz = read(pos,Float32Array,3), faces = read(idx,Uint32Array,1);
  const keys = new Map(), points = [];
  const next = faces.map(i => {
    assert(i < pos.count);
    const pt = xyz.subarray(i*3,i*3+3);
    const key = Buffer.from(pt.buffer,pt.byteOffset,12).toString("hex");
    if (!keys.has(key)) {
      keys.set(key,points.length/3);
      points.push(...pt);
    }
    return keys.get(key);
  });
  const geo = new BufferGeometry();
  geo.setAttribute("position", new Float32BufferAttribute(points,3));
  geo.setIndex(new BufferAttribute(next,1));
  geo.computeVertexNormals();
  const normals = geo.attributes.normal.array;
  // Diffuse only shading normals over connected triangles. Keep the
  // fine detail of narrow fingers. Soften the facial relief more than
  // the torso, fading continuously over the neck (metres, Y up).
  const sum = new Float32Array(normals.length);
  for (let pass=0; pass<14; pass++) {
    sum.set(normals);
    for (let i=0;i<next.length;i+=3) {
      for (let j=i;j<i+3;j++) for(let k=i;k<i+3;k++) {
        for(let d=0;d<3;d++) sum[3*next[j]+d] += normals[3*next[k]+d];
      }
    }
    for (let i=0;i<normals.length;i+=3) {
      const head = Math.min(1, Math.max(0,(points[i+1]-1.46)/.08));
      const weight = pass<2 ? 1 : pass<5 ? Math.min(1,Math.max(0,(.28-Math.abs(points[i]))/.08)) : head;
      const length = Math.hypot(sum[i],sum[i+1],sum[i+2]);
      if (length>0 && weight>0) for(let d=0;d<3;d++){
        normals[i+d] += weight * (sum[i+d]/length - normals[i+d]);
      }
    }
    geo.normalizeNormals();
  }
  for (let j=0;j<faces.length;j++) for(let k=0;k<3;k++) {
    assert.equal(points[3*next[j]+k],xyz[3*faces[j]+k]);
  }
  console.log("Surface vertices",pos.count,"->",keys.size,"verified corners",faces.length);
  pos.count = norm.count = keys.size;
  return new Map([[pos.bufferView,Buffer.from(geo.attributes.position.array.buffer)],
    [norm.bufferView,Buffer.from(normals.buffer)], [idx.bufferView,Buffer.from(next.buffer)]]);
}
