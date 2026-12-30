import labels from "../../../assets/model/labels.json";
import { MODEL } from "../config";
import { awaitModelWorker } from "../offline";
import { refineSkin } from "./refine";
// Loads a body .glb and indexes it by part. Works the same for the placeholder and the Z-Anatomy export:
// top-level groups name the layer (skin / muscle / bone / deep), each glTF node is one part,
// parts.json maps original node names to part_id / side / layer and gives zh / en labels.
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";
import { batch, lookup, type Span } from "./batch";
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { type Depth, type PartInfo, type PartsFile, layerFromName, resolvePartInfo } from "./naming";

declare const __RELAE_INDEX__: Record<"body" | "placeholder", Pick<PartsFile, "nodes" | "model_version">>;

// The decoder initializes at module evaluation. Observe a rejected ready promise
// even when context loss cancels this attempt before loadBody gets to await it.
void MeshoptDecoder.ready?.catch(() => {});

export interface Part {
  key: string;                 // part_id|side|layer
  info: PartInfo;
  node: THREE.Object3D;        // the glTF node (frame for `local`)
  meshes: THREE.Mesh[];
  box: THREE.Box3;             // bounding box in node-local space
  nodeName: string;            // original glTF name (userData.name), not the sanitized three.js name
}

export interface BodyModel {
  root: THREE.Object3D;
  modelVersion: string;
  layers: Map<Depth, THREE.Mesh[]>;
  parts: Part[];
  partAt(hit: THREE.Intersection): Part;
  labels: PartsFile["labels"];
}

// GLTFLoader sanitizes node.name ("Femur.l" -> "Femurl", spaces -> "_"). The original is in userData.name.
export const originalName = (o: THREE.Object3D): string => (o.userData?.name as string | undefined) ?? o.name;

function layerOf(o: THREE.Object3D): Depth | null {
  for (let p: THREE.Object3D | null = o; p; p = p.parent) {
    const l = layerFromName(originalName(p)) ?? layerFromName(p.userData?.layer);
    if (l) return l;
  }
  return null;
}

// The part a mesh belongs to: nearest ancestor-or-self that is a named glTF node and not a layer group.
function partNodeOf(mesh: THREE.Object3D): THREE.Object3D {
  for (let p: THREE.Object3D | null = mesh; p; p = p.parent) {
    if (p.userData?.name && !layerFromName(p.userData.name)) return p;
  }
  return mesh;
}

// Do not share Three's URL-keyed in-flight requests between attempts. A new
// renderer must be able to recover even if an earlier response is still pending.
async function readModel(url: string, signal: AbortSignal, progress?: (ev: ProgressEvent) => void) {
  await awaitModelWorker(signal);
  const response = await fetch(url, { signal, redirect: "error" });
  if (response.status !== 200) throw Error("Model unavailable");
  const total = Number(response.headers.get("content-length"));
  let loaded = 0;
  const stream = response.body;
  const bytes = stream && total > 0 && progress && typeof TransformStream !== "undefined"
    ? await new Response(stream.pipeThrough(new TransformStream({
        transform(chunk, controller) {
          loaded += chunk.byteLength;
          progress(new ProgressEvent("progress", { lengthComputable: true, loaded, total }));
          controller.enqueue(chunk);
        },
      }))).arrayBuffer()
    : await response.arrayBuffer();
  signal.throwIfAborted();
  const header = new DataView(bytes);
  if (bytes.byteLength < 20 || header.getUint32(0, true) !== 0x46546c67 ||
      header.getUint32(4, true) !== 2 || header.getUint32(8, true) !== bytes.byteLength)
    throw Error("Invalid GLB");
  const manager = new THREE.LoadingManager();
  // The shipped GLBs are self-contained. Reject secondary model URLs.
  manager.setURLModifier(() => { throw Error("Unexpected model dependency"); });
  return new GLTFLoader(manager).setMeshoptDecoder(MeshoptDecoder).parseAsync(bytes, "");
}

export async function loadBody(modelUrl: string, partsUrl: string | null, progress: (ev: ProgressEvent) => void, signal: AbortSignal): Promise<BodyModel> {
  await MeshoptDecoder.ready;
  signal.throwIfAborted();
  const [gltf, metadata] = await Promise.all([
    readModel(modelUrl, signal, progress),
    partsUrl ? fetch(partsUrl, { signal, redirect: "error" }).then(r =>
      r.ok ? r.json() as Promise<PartsFile> : null).catch(() => null) : null,
  ]);
  signal.throwIfAborted();
  // Part IDs are persisted in records. Inferring them from names on a partial
  // cache miss can silently relocate or drop marks. Bundle the exact index in
  // the lazy runtime. Keep the existing unknown-version signal for absent metadata.
  const { nodes, model_version: version } = __RELAE_INDEX__[MODEL.placeholder ? "placeholder" : "body"];
  const parts: PartsFile = {
    nodes, labels, model_version: metadata?.model_version === version ? version : "unknown",
  };
  const root = gltf.scene;
  root.updateMatrixWorld(true);

  const byNode = new Map<THREE.Object3D, Part>();
  const partOfMesh = new Map<THREE.Mesh, Part>();
  const layers = new Map<Depth, THREE.Mesh[]>();
  const inv = new THREE.Matrix4(), m = new THREE.Matrix4();

  root.traverse((o) => {
    if (!(o as THREE.Mesh).isMesh) return;
    const mesh = o as THREE.Mesh;
    const node = partNodeOf(mesh);
    let part = byNode.get(node);
    if (!part) {
      const nodeName = originalName(node);
      if (!Object.hasOwn(nodes, nodeName)) throw Error("Model does not match its part index");
      const info = resolvePartInfo(nodeName, layerOf(node), parts);
      if (!info.layer) info.layer = "deep"; // unknown layer: keep it reachable, never drop a part
      part = { key: `${info.part_id}|${info.side}|${info.layer}`, info, node, meshes: [], box: new THREE.Box3(), nodeName };
      byNode.set(node, part);
    }
    part.meshes.push(mesh);
    partOfMesh.set(mesh, part);
    mesh.geometry.computeBoundingBox();
    inv.copy(node.matrixWorld).invert();
    m.multiplyMatrices(inv, mesh.matrixWorld);
    part.box.union(mesh.geometry.boundingBox!.clone().applyMatrix4(m));
  });

  const partList = [...byNode.values()];
  if (partList.length !== Object.keys(nodes).length ||
      new Set(partList.map(p => p.nodeName)).size !== partList.length) throw Error("Incomplete part index");
  for (const p of partList) {
    const l = p.info.layer as Depth;
    if (!layers.has(l)) layers.set(l, []);
    layers.get(l)!.push(...p.meshes);
  }
  // The original boxes above are the persistence contract. Only replace the live skin.
  const skin = layers.get("skin");
  if (skin?.length === 1 && partOfMesh.get(skin[0])?.info.generic) {
    skin[0].geometry = refineSkin(skin[0].geometry);
    const g=skin[0].geometry;
    if(!g.hasAttribute("relief")) g.setAttribute("relief",new THREE.BufferAttribute(new Int8Array(g.attributes.position.count),1,true));
  }
  if (!skin?.length) throw Error("Missing body surface");
  const ranges = new Map<THREE.Object3D, Span[]>();
  for (const [layer, source] of layers) {
    if (source.length === 1) continue;
    const {mesh, spans} = batch(source, partOfMesh, root);
    ranges.set(mesh, spans);
    layers.set(layer, [mesh]);
  }
  function partAt(hit: THREE.Intersection) {
    const spans = ranges.get(hit.object);
    if (spans) return lookup(spans, hit.faceIndex);
    const part = partOfMesh.get(hit.object as THREE.Mesh);
    if (!part) throw Error("Missing part");
    return part;
  }
  return { root, modelVersion: parts.model_version, layers, parts: partList, partAt, labels };
}
