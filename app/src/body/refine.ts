import { BufferAttribute, BufferGeometry, Vector3 } from "three";

// Reuse the same vertex buffers for both levels. The original indices
// reference the unchanged prefix of the refined buffers.
export const motionSkin = new WeakMap<BufferGeometry,BufferGeometry>();

// Only the packed RELAE skin has this topology and metre-scale frame.
// Insert one point per shared edge. The midpoint is pulled towards the
// endpoint tangent planes, capped to avoid rounding across finger gaps.
export function refineSkin(g: BufferGeometry, faceEnds?: Uint32Array): BufferGeometry {
  const {position:p,normal:n} = g.attributes;
  if (!g.index || p.count!==30018 || g.index.count!==180000 ||
      n?.count!==p.count || Object.keys(g.attributes).length!==2) return g;
  const ids = g.index.array;
  const points = new Float32Array(65535*3);
  const normals = new Float32Array(points.length);
  points.set(p.array); normals.set(n.array);
  const splits = new Map<number,number>();
  const a=new Vector3(), b=new Vector3(), na=new Vector3(), nb=new Vector3();
  const d=new Vector3(), offset=new Vector3(), mid=new Vector3();
  function key(i:number,j:number){return Math.min(i,j)*p.count+Math.max(i,j)}
  function edge(i:number,j:number) {
    const id=key(i,j);
    if (splits.has(id)) return;
    a.fromBufferAttribute(p,i); b.fromBufferAttribute(p,j);
    mid.addVectors(a,b).multiplyScalar(.5);
    const x=Math.abs(mid.x), y=mid.y;
    const hand=x>.206 && y>.68 && y<.95;
    const knee=x<.17 && y>.36 && y<.56;
    const collar=y>1.25 && y<1.52;
    if (!(hand || knee || collar || y>1.52)) return;
    d.subVectors(b,a);
    const length=d.length();
    if(length<(hand ? .003 : .006))return;
    na.fromBufferAttribute(n,i); nb.fromBufferAttribute(n,j);
    if(na.dot(nb)<.35) return;
    offset.copy(na).multiplyScalar(-d.dot(na)).addScaledVector(nb,d.dot(nb))
      .multiplyScalar(.125).clampLength(0,Math.min(hand ? .00038 : .0012,length*.065));
    const k=p.count+splits.size;
    if(k>=65535)throw Error("Review packed skin refinement budget");
    mid.add(offset).toArray(points,k*3);
    na.add(nb).normalize().toArray(normals,k*3);
    splits.set(id,k);
  }
  for(let j=0;j<ids.length;j+=3){
    edge(ids[j],ids[j+1]); edge(ids[j+1],ids[j+2]); edge(ids[j+2],ids[j]);
  }
  // Limit displacement on both sides of each edge. Skinny source faces
  // can invert even with an edge-relative cap. Leave their splits planar.
  for(let j=0;j<ids.length;j+=3){
    const i=ids[j], k=ids[j+1], l=ids[j+2];
    a.fromBufferAttribute(p,i); b.fromBufferAttribute(p,k); mid.fromBufferAttribute(p,l);
    const longest=Math.max(a.distanceToSquared(b),a.distanceToSquared(mid),b.distanceToSquared(mid));
    if(d.subVectors(b,a).cross(offset.subVectors(mid,a)).lengthSq() >= longest*.006**2)continue;
    function flatten(x:number,y:number,v:Vector3,t:Vector3){
      const index=splits.get(key(x,y));
      if(index) d.addVectors(v,t).multiplyScalar(.5).toArray(points,index*3);
    }
    flatten(i,k,a,b); flatten(k,l,b,mid); flatten(l,i,mid,a);
  }
  // Partial triangles at the boundaries must use the same edge points.
  const out=new Uint16Array(ids.length*4);
  let cursor=0;
  function tri(i:number,j:number,k:number){out[cursor++]=i;out[cursor++]=j;out[cursor++]=k}
  for(let j=0;j<ids.length;j+=3){
    const i=ids[j], k=ids[j+1], l=ids[j+2];
    const u=splits.get(key(i,k)), v=splits.get(key(k,l)), w=splits.get(key(l,i));
    if(u && v && w){tri(i,u,w);tri(k,v,u);tri(l,w,v);tri(u,v,w)}
    else if(u && v){tri(k,v,u);tri(i,u,l);tri(u,v,l)}
    else if(v && w){tri(l,w,v);tri(k,v,i);tri(v,w,i)}
    else if(w && u){tri(i,u,w);tri(l,w,k);tri(w,u,k)}
    else if(u){tri(i,u,l);tri(u,k,l)}
    else if(v){tri(k,v,i);tri(v,l,i)}
    else if(w){tri(l,w,k);tri(w,i,k)}
    else tri(i,k,l);
    if(faceEnds) faceEnds[j/3]=cursor;
  }
  const count=p.count+splits.size;
  const result = new BufferGeometry();
  result.setAttribute("position",new BufferAttribute(points.slice(0,3*count),3));
  result.setAttribute("normal",new BufferAttribute(normals.slice(0,3*count),3));
  result.setIndex(new BufferAttribute(out.slice(0,cursor),1));
  result.computeBoundingBox(); result.computeBoundingSphere();
  result.setAttribute("relief",relief(result));
  const light = new BufferGeometry();
  light.setAttribute("position",result.attributes.position);
  light.setAttribute("relief",result.attributes.relief);
  light.setAttribute("normal",result.attributes.normal);
  light.setIndex(new BufferAttribute(new Uint16Array(ids),1));
  light.boundingSphere=result.boundingSphere;
  light.boundingBox=result.boundingBox;
  motionSkin.set(result,light);
  return result;
}

// Signed change of the surface normal along connected edges. Smooth over
// the mesh only, never across a gap (e.g. between two fingers).
function relief(g:BufferGeometry){
  const {position:p,normal:n}=g.attributes;
  const ids=g.index!.array;
  const sum=new Float32Array(p.count), degree=new Uint16Array(p.count);
  const d=new Vector3(), a=new Vector3(), b=new Vector3();
  for(let k=0;k<ids.length;k+=3) for(let j=0;j<3;j++){
    const i=ids[k+j], l=ids[k+(j+1)%3];
    d.subVectors(a.fromBufferAttribute(p,i),b.fromBufferAttribute(p,l)).normalize();
    const response=d.dot(a.fromBufferAttribute(n,i).sub(b.fromBufferAttribute(n,l)));
    const v=Math.min(.32,Math.max(-.32,response));
    sum[i]+=v; sum[l]+=v; degree[i]++; degree[l]++;
  }
  const temp=new Float32Array(p.count);
  for(let i=0;i<p.count;i++)sum[i]/=degree[i]||1;
  for(let pass=0;pass<3;pass++){
    temp.fill(0);
    for(let k=0;k<ids.length;k+=3)for(let j=0;j<3;j++){
      const i=ids[k+j], l=ids[k+(j+1)%3];
      temp[i]+=sum[l]; temp[l]+=sum[i];
    }
    for(let i=0;i<p.count;i++)sum[i]=.4*sum[i]+.6*temp[i]/(degree[i]||1);
  }
  return new BufferAttribute(Int8Array.from(sum,x=>Math.round(x*390)),1,true);
}
