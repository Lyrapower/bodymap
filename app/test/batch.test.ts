import { it, expect } from "vitest";
import * as T from "three";
import type { Part } from "../src/body/model";
import { batch, lookup } from "../src/body/batch";

it("maps both sides of each boundary and rejects unknown faces", () => {
  const root = new T.Group();
  root.position.y = 1;
  const a = new T.Mesh(new T.PlaneGeometry());
  const b = new T.Mesh(new T.PlaneGeometry().toNonIndexed());
  a.position.x = -1; b.position.x = 1;
  root.add(a,b);
  root.updateMatrixWorld(true);
  const left = {node:a} as unknown as Part, right = {node:b} as unknown as Part;
  const {mesh,spans} = batch([a,b],new Map([[a,left],[b,right]]),root);
  root.updateMatrixWorld(true);
  expect([0,1,2,3].map(i=>lookup(spans,i))).toEqual([left,left,right,right]);
  for (const bad of [-1,4,1.5,NaN,undefined,null]) expect(()=>lookup(spans,bad)).toThrow();
  for (const [x,p] of [[-1,left],[1,right]] as const) {
    const ray = new T.Raycaster(new T.Vector3(x,1,1),new T.Vector3(0,0,-1));
    expect(lookup(spans,ray.intersectObject(mesh)[0].faceIndex)).toBe(p);
  }
});
