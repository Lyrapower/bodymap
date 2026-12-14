import * as T from "three";
import type { Part } from "./model";

export interface Span { end: number; part: Part }
export function lookup(spans: Span[], face: number | null | undefined): Part {
  if (face == null || !Number.isInteger(face) || face < 0) throw Error("Invalid face");
  let lo = 0, hi = spans.length;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (face < spans[mid].end) hi = mid;
    else lo = mid + 1;
  }
  if (!spans[lo]) throw Error("Unmapped face");
  return spans[lo].part;
}

// Keep original part frames for persisted coordinates. Copy only render attributes,
// in source order, so a ray hit identifies exactly one half-open triangle range.
export function batch(meshes: T.Mesh[], owners: Map<T.Mesh, Part>, root: T.Object3D) {
  const spans: Span[] = [];
  let vertices = 0, count = 0;
  for (const {geometry:g} of meshes) {
    vertices += g.attributes.position.count;
    count += g.index?.count ?? g.attributes.position.count;
  }
  const pos = new T.BufferAttribute(new Float32Array(vertices*3),3);
  // Unit normals only. Keep positions and all original part frames at full precision.
  const norm = new T.BufferAttribute(new Int16Array(vertices*3),3,true);
  const idx = new Uint32Array(count);
  const inverse = root.matrixWorld.clone().invert();
  let base = 0, offset = 0;
  const v = new T.Vector3();
  for (const m of meshes) {
    const g = m.geometry;
    const matrix = inverse.clone().multiply(m.matrixWorld);
    const normal = new T.Matrix3().getNormalMatrix(matrix);
    const n = g.attributes.position.count;
    if (!g.attributes.normal) g.computeVertexNormals();
    for (let j=0;j<n;j++) {
      v.fromBufferAttribute(g.attributes.position,j).applyMatrix4(matrix);
      pos.setXYZ(base+j,v.x,v.y,v.z);
      v.fromBufferAttribute(g.attributes.normal,j).applyNormalMatrix(normal);
      norm.setXYZ(base+j,v.x,v.y,v.z);
    }
    const length = g.index?.count ?? n;
    if (length%3) throw Error("Incomplete triangle");
    for (let j=0;j<length;j++) idx[offset++] = base + (g.index?.getX(j) ?? j);
    spans.push({end:offset/3,part:owners.get(m)!});
    base += n;
    m.visible = false;
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position",pos).setAttribute("normal",norm);
  geo.setIndex(new T.BufferAttribute(idx,1));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  const mesh = new T.Mesh(geo);
  root.add(mesh);
  return {mesh, spans};
}
