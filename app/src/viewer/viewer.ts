// The 3D viewer: renders the body, frames views, tells taps from drags, and turns a tap into a body coordinate.
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { BodyModel, Part } from "../body/model";
import type { Depth, Side } from "../body/naming";
import { fromLocal, toLocal, viewFromDirection, type View } from "../body/coords";
import { Marker, MARK_COLOR } from "./marker";
import type { Mark } from "../records";

export interface Location { part_id: string; side: Side; local: [number, number, number]; depth: Depth; view: View }
export interface Pick { location: Location; point: THREE.Vector3; normal: THREE.Vector3; part: Part; surfacePart: Part }
export type ViewPreset = "full" | "upper" | "lower";

const PRESETS: Record<ViewPreset, { cy: number; h: number; w: number }> = {
  full: { cy: 0.93, h: 1.95, w: 0.92 },
  upper: { cy: 1.37, h: 0.84, w: 0.92 },
  lower: { cy: 0.47, h: 1.0, w: 0.46 },
};
const LAYER_ORDER: Depth[] = ["skin", "muscle", "bone", "deep"];
const TAP_SLOP_PX = 8, TAP_MAX_MS = 550, UNDERLYING_MAX_M = 0.06, ENVELOPE_SKIP_M = 0.02;

import { motionSkin } from "../body/refine";
import { anatomyMaterial, skinMaterial } from "./surface";
const LAYER_MATERIAL: Record<Depth, () => THREE.Material> = {
  skin: skinMaterial,
  muscle: () => anatomyMaterial("muscle"),
  bone: () => anatomyMaterial("bone"),
  deep: () => new THREE.MeshStandardMaterial({ color: "#d9d3e6", roughness: 0.7, metalness: 0 }),
};

export class Viewer {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(28, 1, 0.02, 30);
  readonly controls: OrbitControls;
  readonly markers: Marker[] = [];
  readonly picks: Pick[] = [];
  private links: THREE.Line[] = [];
  model: BodyModel | null = null;
  reducedMotion = false;
  onPick: (p: Pick) => void = () => {};

  private raycaster = new THREE.Raycaster();
  private visible = new Set<Depth>(["skin"]);
  private dirty = true;
  private frameInsets = { top: 0, bottom: 0, right: 0 };
  private preset: ViewPreset = "full";
  tween: { from: THREE.Vector3; to: THREE.Vector3; tFrom: THREE.Vector3; tTo: THREE.Vector3; t0: number; ms: number } | null = null;
  private worldBoxes = new Map<Part, THREE.Box3>();

  constructor(private canvas: HTMLCanvasElement, context: WebGL2RenderingContext) {
    this.renderer = new THREE.WebGLRenderer({ canvas, context, antialias: true, alpha: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xd8d3ca, 1.6));
    const key = new THREE.DirectionalLight(0xffffff, 1.5); key.position.set(-1.5, 3, 2.5); this.scene.add(key);
    const fill = new THREE.DirectionalLight(0xe8ecff, 0.6); fill.position.set(2, 1, -2); this.scene.add(fill);

    this.controls = new OrbitControls(this.camera);
    Object.assign(this.controls, { enableDamping: true, dampingFactor: 0.09, minDistance: 0.35, maxDistance: 7, rotateSpeed: 0.8, screenSpacePanning: true });
    this.controls.minPolarAngle = 0.15; this.controls.maxPolarAngle = Math.PI - 0.15;
    this.controls.addEventListener("change", () => (this.dirty = true));
    // A touch on the body ends any re-framing animation: the person's turn wins over the panel's re-fit.
    this.controls.addEventListener("start", () => { this.stopTap = !!this.turn || (!!this.focused && !!this.tween); this.turn = null; this.tween = null; });
    this.camera.position.set(0, 0.93, 5);
    this.controls.target.set(0, 0.93, 0);
  }

  private lifetime = new AbortController();
  private observer?: ResizeObserver;

  // No document input, resize callbacks or idle draws before the first real frame.
  start(onFailure: () => void) {
    const { signal } = this.lifetime;
    this.resize();
    this.frame(performance.now());
    if (this.renderer.getContext().isContextLost() || !this.renderer.info.render.triangles)
      throw Error("Body did not draw");
    this.controls.connect(this.canvas);
    this.listenTaps();
    if (typeof ResizeObserver !== "undefined") {
      this.observer = new ResizeObserver(() => {
        if (!signal.aborted) try { this.resize(); } catch { onFailure(); }
      });
      this.observer.observe(this.canvas);
    }
    this.renderer.setAnimationLoop(now => {
      if (!signal.aborted) try { this.frame(now); } catch { onFailure(); }
    });
  }

  dispose() {
    if (this.lifetime.signal.aborted) return;
    this.lifetime.abort();
    this.renderer.setAnimationLoop(null);
    this.observer?.disconnect();
    if (this.controls.domElement) this.controls.dispose();
    this.onPick = this.onFocusChange = () => {};
    this.focused = null;
    this.clearMarks();
    const materials = new Set<THREE.Material>([this.surface]);
    for (const layer of this.model?.layers.values() ?? []) for (const mesh of layer) {
      motionSkin.get(mesh.geometry)?.dispose();
      mesh.geometry.dispose();
      for (const mat of [mesh.material].flat()) materials.add(mat);
    }
    materials.forEach(m => m.dispose());
    this.scene.clear();
    this.renderer.dispose();
  }

  private surface = skinMaterial();
  private sweepStart = -Infinity;

  setFinish(index: number) {
    this.surface.uniforms.finish.value = index;
    this.sweepStart = performance.now();
    this.dirty = true;
  }

  setModel(model: BodyModel) {
    this.model = model;
    for (const [layer, meshes] of model.layers) {
      const mat = layer === "skin" ? this.surface : LAYER_MATERIAL[layer]();
      for (const m of meshes) { m.material = mat; m.renderOrder = layer === "skin" ? 2 : 1; }
    }
    this.sweepStart = performance.now();
    this.scene.add(model.root);
    model.root.updateMatrixWorld(true);
    for (const p of model.parts) this.worldBoxes.set(p, p.box.clone().applyMatrix4(p.node.matrixWorld));
    this.applyLayers();
    this.frameView(this.preset, false);
  }

  // ---------- layers and views ----------
  layers(): Depth[] { return LAYER_ORDER.filter((l) => this.model?.layers.has(l)); }
  isVisible(l: Depth) { return this.visible.has(l); }
  setLayer(l: Depth, on: boolean): boolean {
    if (!this.model?.layers.has(l)) return false;
    if (!on && [...this.visible].filter((x) => this.model?.layers.has(x)).length <= 1) return false; // keep at least one layer
    on ? this.visible.add(l) : this.visible.delete(l);
    this.applyLayers();
    if (this.focused && !this.visible.has(this.focused.location.depth)) this.frameView(this.preset);
    return true;
  }
  private fade: { from:number; to:number; start:number } | null = null;
  private syncDepth(animate=false) {
    const layered = this.visible.size > 1;
    const u=this.surface.uniforms.reveal;
    const target=Number(layered);
    if (animate && !this.reducedMotion && this.visible.has("skin") && target!==u.value) {
      this.fade={from:u.value,to:target,start:performance.now()};
    } else {
      this.fade=null;
      u.value=target;
    }
    this.surface.depthWrite = !layered;
  }

  private applyLayers() {
    if (!this.model) return;
    for (const [layer, meshes] of this.model.layers) for (const m of meshes) m.visible = this.visible.has(layer);
    this.syncDepth(true);
    // A mark lives on its layer: peel the skin and the skin marks go with it.
    this.markers.forEach((mk, i) => (mk.mesh.visible = this.visible.has(this.picks[i].location.depth)));
    this.dirty = true;
  }

  setInsets(top: number, bottom: number, right = 0) {
    const changed = this.frameInsets.right !== right || Math.abs(top - this.frameInsets.top) > 2 || Math.abs(bottom - this.frameInsets.bottom) > 2;
    // A translated or expanded panel takes effect immediately. Tweening
    // from the previous larger scale could cover the feet for several frames.
    const shrinking = top + bottom > this.frameInsets.top + this.frameInsets.bottom ||
      right > this.frameInsets.right;
    this.frameInsets = { top, bottom, right }; this.resize();
    // The panel grows when a record opens; keep the whole preset in the free area instead of letting the feet slide under it.
    if (changed && this.model) {
      if (this.focused) this.focusLast(!shrinking);
      else this.frameView(this.preset, !shrinking);
    }
  }

  private focused: Pick | null = null;
  get isFocused() { return this.focused !== null; }
  onFocusChange = () => {};

  focusLast(animate=true) {
    const mark = this.picks[this.picks.length-1];
    if (!mark || !this.visible.has(mark.location.depth)) return;
    this.turn=null;
    const free = Math.max(120,this.canvas.clientHeight-this.frameInsets.top-this.frameInsets.bottom);
    const width = Math.max(120,this.canvas.clientWidth-this.frameInsets.right-118);
    // Fit a 32 cm neighbourhood, independent of how far the form has expanded.
    const distance = .16*this.canvas.clientHeight /
      (Math.tan(THREE.MathUtils.degToRad(this.camera.fov/2))*Math.min(free,width));
    const dir=this.camera.position.clone().sub(this.controls.target).normalize();
    if (dir.dot(mark.normal)<.32) dir.copy(mark.normal);
    const target=mark.point.clone();
    this.focused=mark;
    this.onFocusChange();
    this.travel(target.clone().addScaledVector(dir,distance),target,animate);
  }

  frameView(preset: ViewPreset, animate = true) {
    this.turn = null;
    this.preset = preset;
    if (this.focused) {this.focused=null;this.onFocusChange();}
    const { cy, h, w } = PRESETS[preset];
    const H = this.canvas.clientHeight || 1, W = this.canvas.clientWidth || 1;
    const free = Math.max(0.1, (H - this.frameInsets.top - this.frameInsets.bottom) / H);
    const tanV = Math.tan(THREE.MathUtils.degToRad(this.camera.fov) / 2);
    // Full-body mode must also clear the side controls on split screens.
    const width = W - this.frameInsets.right;
    const clearance = this.frameInsets.right ? 94 : 68;
    const span = Math.max(120, width - 2 * clearance);
    const dist = Math.max(
      (h / 2) / (tanV * free * (preset === "full" ? 0.977 : 0.88)),
      (w / 2) / (tanV * (width / H) * 0.9),
      preset === "full" ? 0.35 / (tanV * (span / H)) : 0,
    );
    const dir = this.camera.position.clone().sub(this.controls.target);
    if (dir.lengthSq() < 1e-8) dir.set(0, 0, 1);
    dir.normalize();
    const tTo = new THREE.Vector3(0, cy, 0);
    // Zoom-out limit follows the framing, so a short screen can always fit the whole body.
    this.controls.maxDistance = Math.max(7, dist * 1.3);
    const to = tTo.clone().addScaledVector(dir, dist);
    this.travel(to,tTo,animate);
  }

  private travel(to:THREE.Vector3,tTo:THREE.Vector3,animate:boolean) {
    if (!animate || this.reducedMotion) {
      this.tween = null; this.camera.position.copy(to); this.controls.target.copy(tTo); this.controls.update(); this.dirty = true; return;
    }
    this.tween = { from: this.camera.position.clone(), to, tFrom: this.controls.target.clone(), tTo, t0: performance.now(), ms: 650 };
  }

  // Rotate around the body to face a given side. Used by tests and later by a front/back control.
  private turn: { start: number; end: number; tilt: number; t0: number } | null = null;

  // Snap a side view to the opposite face. Rotate around the current pivot
  // instead of interpolating a chord through the subject.
  flip() {
    if (!this.model || this.turn) return;
    this.tween = null;
    // Flush residual drag momentum before choosing the destination.
    const damping = this.controls.enableDamping;
    this.controls.enableDamping = false;
    this.controls.update();
    this.controls.enableDamping = damping;
    const start = this.controls.getAzimuthalAngle();
    const end = Math.cos(start) >= 0 ? Math.sign(start || 1) * Math.PI : 0;
    if (this.reducedMotion) this.faceAzimuth(end);
    else this.turn = { start, end, tilt: this.controls.getPolarAngle(), t0: performance.now() };
  }

  faceAzimuth(radians: number) {
    this.turn = null;
    this.tween = null; // a turn, from a finger or from code, ends any re-framing animation
    const d = this.camera.position.distanceTo(this.controls.target);
    this.camera.position.set(this.controls.target.x + Math.sin(radians) * d, this.controls.target.y, this.controls.target.z + Math.cos(radians) * d);
    this.controls.update(); this.dirty = true;
  }

  private resize() {
    const W = this.canvas.clientWidth, H = this.canvas.clientHeight;
    if (!W || !H) return;
    this.renderer.setSize(W, H, false);
    this.camera.aspect = W / H;
    // Centre the body in the free area between the header and the bottom panel.
    const shift = H / 2 - (this.frameInsets.top + (H - this.frameInsets.bottom)) / 2;
    this.camera.setViewOffset(W, H, this.frameInsets.right / 2, shift, W, H);
    this.camera.updateProjectionMatrix();
    this.dirty = true;
  }

  // ---------- taps ----------
  private stopTap = false;
  private listenTaps() {
    const opts = { signal: this.lifetime.signal };
    const down = new Map<number, { x: number; y: number; t: number }>();
    let multi = false, moved = false;
    this.canvas.addEventListener("pointerdown", (e) => {
      if (down.size === 0) { multi = false; moved = false; }
      down.set(e.pointerId, { x: e.clientX, y: e.clientY, t: performance.now() });
      if (down.size > 1) multi = true;
    }, opts);
    this.canvas.addEventListener("pointermove", (e) => {
      const d = down.get(e.pointerId);
      if (d && Math.hypot(e.clientX - d.x, e.clientY - d.y) > TAP_SLOP_PX) moved = true;
    }, opts);
    const up = (e: PointerEvent, cancelled: boolean) => {
      const d = down.get(e.pointerId);
      down.delete(e.pointerId);
      if (this.stopTap || !d || cancelled || multi || moved || down.size > 0) return;
      if (performance.now() - d.t > TAP_MAX_MS) return;
      const r = this.canvas.getBoundingClientRect();
      const pick = this.pickAt(e.clientX - r.left, e.clientY - r.top);
      if (pick) this.addMark(pick);
    };
    this.canvas.addEventListener("pointerup", (e) => up(e, false), opts);
    this.canvas.addEventListener("pointercancel", (e) => up(e, true), opts);
  }

  pickAt(x: number, y: number): Pick | null {
    if (!this.model) return null;
    const W = this.canvas.clientWidth, H = this.canvas.clientHeight;
    this.raycaster.setFromCamera(new THREE.Vector2((x / W) * 2 - 1, -(y / H) * 2 + 1), this.camera);
    const targets: THREE.Object3D[] = [];
    for (const [layer, meshes] of this.model.layers) if (this.visible.has(layer)) targets.push(...meshes);
    const hit = this.raycaster.intersectObjects(targets, false)[0];
    if (!hit || !hit.face) return null;
    const surfacePart = this.model.partAt(hit);
    const part = surfacePart.info.generic ? this.underlying(hit) : surfacePart.info.envelope ? this.behindEnvelope(hit, surfacePart) : surfacePart;
    const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
    if (normal.dot(this.raycaster.ray.direction) > 0) normal.negate();
    const local = toLocal(part.node.worldToLocal(hit.point.clone()), part.box);
    const view = viewFromDirection(this.camera.position.clone().sub(this.controls.target));
    return {
      location: { part_id: part.info.part_id, side: part.info.side, local, depth: surfacePart.info.layer as Depth, view },
      point: hit.point.clone(), normal, part, surfacePart,
    };
  }

  // A tap on a whole-body surface (skin) is named by the anatomical part underneath it.
  private underlying(surfaceHit: THREE.Intersection): Part {
    const m = this.model!;
    const hits = this.innerHits().filter((h) => h.distance >= surfaceHit.distance - 0.002 && h.distance - surfaceHit.distance <= UNDERLYING_MAX_M);
    if (hits.length) return this.skipEnvelope(hits);
    let best: Part | null = null, bestD = Infinity;
    for (const p of m.parts) {
      if (p.info.generic || p.info.envelope) continue;
      const d = this.worldBoxes.get(p)!.distanceToPoint(surfaceHit.point);
      if (d < bestD) { bestD = d; best = p; }
    }
    return best ?? m.partAt(surfaceHit);
  }

  // A tap that lands on a fascia / bursa / sheath is named by the muscle or bone right behind it, if any.
  private behindEnvelope(hit: THREE.Intersection, envelope: Part): Part {
    const hits = this.innerHits().filter((h) => h.distance >= hit.distance - 0.002 && h.distance - hit.distance <= ENVELOPE_SKIP_M);
    return hits.length ? this.skipEnvelope(hits) : envelope;
  }

  private innerHits(): THREE.Intersection[] {
    const inner: THREE.Object3D[] = [];
    for (const [layer, meshes] of this.model!.layers) if (layer !== "skin") inner.push(...meshes);
    return this.raycaster.intersectObjects(inner, false).filter(hit => !this.model!.partAt(hit).info.generic);
  }

  // First part along the ray, stepping past wrappings that have a real part within ENVELOPE_SKIP_M behind them.
  private skipEnvelope(hits: THREE.Intersection[]): Part {
    const m = this.model!;
    const first = m.partAt(hits[0]);
    if (!first.info.envelope) return first;
    const solid = hits.find((h) => !m.partAt(h).info.envelope && h.distance - hits[0].distance <= ENVELOPE_SKIP_M);
    return solid ? m.partAt(solid) : first;
  }

  savedPart(loc: Omit<Location, "view">): Part | undefined {
    const parts = this.model?.parts;
    if (!parts) return;
    const exact = parts.filter(p => p.info.part_id === loc.part_id && p.info.side === loc.side);
    if (exact.length) return exact.find(p => !p.info.generic) ?? exact[0];
    // Only direct old bone hits prove the tibia frame. Skin and muscle are
    // surface depths and could have been anchored to either mesh.
    const alias = loc.part_id === "hip" ? "hip_bone"
      : loc.part_id === "tibia" && loc.depth === "bone" ? "tibia_bone" : null;
    if (alias) return parts.find(p => p.info.part_id === alias && p.info.side === loc.side && p.info.layer === "bone");
  }

  // Keep the recorded depth for identity even when printing on the skin.
  locationToWorld(loc: Pick["location"] | Omit<Location, "view">, surfaceDepth: Depth = loc.depth): { point: THREE.Vector3; normal: THREE.Vector3 } | null {
    const m = this.model; if (!m) return null;
    const part = this.savedPart(loc);
    if (!part) return null;
    const pl = fromLocal(loc.local, part.box);
    const p = part.node.localToWorld(new THREE.Vector3(pl.x, pl.y, pl.z));
    const centre = this.worldBoxes.get(part)!.getCenter(new THREE.Vector3());
    const out = p.clone().sub(centre); if (out.lengthSq() < 1e-10) out.set(0, 0, 1); out.normalize();
    // On concave bones the centre ray can miss the recorded face and land
    // on the far wall. Recover a direct mark on its original part instead.
    if (surfaceDepth === part.info.layer && !part.info.generic) {
      const triangle = new THREE.Triangle(), q = new THREE.Vector3();
      const point = new THREE.Vector3(), normal = new THREE.Vector3();
      let best = Infinity;
      for (const mesh of part.meshes) {
        const { index, attributes: {position} } = mesh.geometry;
        const corners = [triangle.a,triangle.b,triangle.c];
        for (let i=0;i<(index?.count ?? position.count);i+=3) {
          for (let j=0;j<3;j++) corners[j].fromBufferAttribute(position,index?.getX(i+j) ?? i+j).applyMatrix4(mesh.matrixWorld);
          triangle.closestPointToPoint(p,q);
          const d = q.distanceToSquared(p);
          if (d < best) { best = d; point.copy(q); triangle.getNormal(normal); }
        }
      }
      if (best < 0.003 ** 2 && normal.lengthSq()) return {point,normal};
    }
    const surface = m.layers.get(surfaceDepth) ?? part.meshes;
    const rc = new THREE.Raycaster(p.clone().addScaledVector(out, 0.5), out.clone().negate(), 0, 1.5);
    const hits = rc.intersectObjects(surface, false);
    if (!hits.length) return { point: p, normal: out };
    hits.sort((a, b) => a.point.distanceTo(p) - b.point.distanceTo(p));
    const h = hits[0];
    const n = h.face ? h.face.normal.clone().transformDirection(h.object.matrixWorld) : out;
    if (n.dot(out) < 0) n.negate();
    return { point: h.point.clone(), normal: n };
  }

  addMark(pick: Pick, intensity = 5, notify = true) {
    const mk = new Marker(pick.point, pick.normal, intensity);
    if (this.focused) this.frameView(this.preset);
    this.markers.push(mk); this.picks.push(pick);
    this.scene.add(mk.mesh);
    this.dirty = true;
    if (notify) this.onPick(pick);
    return this.markers.length - 1;
  }
  removeMark(i: number) {
    const mk = this.markers[i]; if (!mk) return;
    this.scene.remove(mk.mesh); mk.dispose();
    if (this.focused === this.picks[i]) this.frameView(this.preset);
    this.markers.splice(i, 1); this.picks.splice(i, 1);
    this.dirty = true;
  }
  clearMarks() {
    while (this.markers.length) this.removeMark(this.markers.length - 1);
    this.clearLinks();
  }
  styleMark(i: number, m: { intensity: number; shape: string; radius?: number }) {
    const mk = this.markers[i]; if (!mk) return;
    mk.setIntensity(m.intensity); mk.setShape(m.shape, m.radius ?? 0.3); this.dirty = true;
  }
  private clearLinks() { for (const l of this.links) { this.scene.remove(l); l.geometry.dispose(); (l.material as THREE.Material).dispose(); } this.links = []; this.dirty = true; }
  /** A thin line from a mark to where it goes (line / radiating). */
  private addLink(a: THREE.Vector3, b: THREE.Vector3, na: THREE.Vector3, nb: THREE.Vector3) {
    const pts: THREE.Vector3[] = [];
    for (let k = 0; k <= 12; k++) { const t = k / 12; pts.push(a.clone().lerp(b, t).addScaledVector(na.clone().lerp(nb, t), 0.012)); }
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), new THREE.LineBasicMaterial({ color: MARK_COLOR, transparent: true, opacity: 0.6, depthWrite: false }));
    line.renderOrder = 9; this.scene.add(line); this.links.push(line); this.dirty = true;
  }
  /** Redraw a saved record's marks from body coordinates. Replaces what is on the body. */
  showMarks(marks: Mark[]) {
    this.clearMarks();
    for (const m of marks) {
      const w = this.locationToWorld(m.location); if (!w) continue;
      const part = this.savedPart(m.location); if (!part) continue;
      const i = this.addMark({ location: { ...m.location, view: m.location.view ?? "anterior" }, point: w.point, normal: w.normal, part, surfacePart: part }, m.intensity, false);
      this.styleMark(i, m);
      if (m.to) { const t = this.locationToWorld(m.to); if (t) this.addLink(w.point, t.point, w.normal, t.normal); }
    }
    this.applyLayers();
  }
  /** Render the body with the given marks from an azimuth (0 = front, PI = back) to a PNG data URL. The on-screen state is restored after. */
  snapshot(marks: Mark[], azimuth: number, w = 600, h = 900): string {
    const keepPos = this.camera.position.clone(), keepTarget = this.controls.target.clone();
    const previous = {focused:this.focused,turn:this.turn,tween:this.tween,fade:this.fade,preset:this.preset};
    const reveal=this.surface.uniforms.reveal.value;
    this.focused=null;
    const keepVis = new Set(this.visible), keepSize = new THREE.Vector2(); this.renderer.getSize(keepSize);
    const keepInsets = this.frameInsets, keepPr = this.renderer.getPixelRatio();
    const savedMarkers = this.markers.splice(0), savedPicks = this.picks.splice(0), savedLinks = this.links;
    this.links = [];
    try {
      for (const mk of savedMarkers) this.scene.remove(mk.mesh);
      for (const l of savedLinks) this.scene.remove(l);
      this.visible = new Set<Depth>(["skin"]); this.applyLayersQuiet(); this.syncDepth();
      this.renderer.setPixelRatio(1); this.renderer.setSize(w, h, false);
      this.camera.aspect = w / h; this.camera.setViewOffset(w, h, 0, 0, w, h); this.camera.updateProjectionMatrix();
      this.frameInsets = { top: 0, bottom: 0, right: 0 };
      this.camera.position.set(0, 0.93, 5); this.controls.target.set(0, 0.93, 0);
      this.frameView("full", false);
      this.faceAzimuth(azimuth);
      // marks for the snapshot: skin-depth drawing so they sit on the visible surface
      for (const m of marks) {
        const wld = this.locationToWorld(m.location, "skin"); if (!wld) continue;
        const mk = new Marker(wld.point, wld.normal, m.intensity); mk.setShape(m.shape, m.radius ?? 0.3);
        mk.update(performance.now() + 5000, this.camera, h, true); mk.setPrint(m.intensity); this.scene.add(mk.mesh); this.markers.push(mk);
        if (m.to) { const t = this.locationToWorld(m.to, "skin"); if (t) this.addLink(wld.point, t.point, wld.normal, t.normal); }
      }
      this.renderer.render(this.scene, this.camera);
      return this.renderer.domElement.toDataURL("image/png");
    } finally {
      for (const mk of this.markers) { this.scene.remove(mk.mesh); mk.dispose(); }
      this.markers.length = 0; this.clearLinks();
      this.markers.push(...savedMarkers); this.picks.push(...savedPicks); this.links = savedLinks;
      for (const mk of savedMarkers) this.scene.add(mk.mesh);
      for (const l of savedLinks) this.scene.add(l);

      this.visible = keepVis; this.applyLayersQuiet(); this.syncDepth();
      this.renderer.setPixelRatio(keepPr); this.renderer.setSize(keepSize.x, keepSize.y, false);
      this.frameInsets = keepInsets; this.resize();
      this.camera.position.copy(keepPos); this.controls.target.copy(keepTarget); this.controls.update();
      Object.assign(this,previous);
      this.surface.uniforms.reveal.value=reveal;
      this.dirty = true;
    }
  }
  private applyLayersQuiet() { if (!this.model) return; for (const [layer, meshes] of this.model.layers) for (const m of meshes) m.visible = this.visible.has(layer); }

  setReducedMotion(on: boolean) { this.reducedMotion = on; if (on) { if (this.tween) this.travel(this.tween.to,this.tween.tTo,false); if (this.turn) this.faceAzimuth(this.turn.end); } this.dirty = true; }

  // Project a world point to canvas CSS pixels (for tests and overlays).
  screenOf(x: number, y: number, z: number) { return this.project(new THREE.Vector3(x, y, z)); }
  project(p: THREE.Vector3) {
    const v = p.clone().project(this.camera);
    return { x: (v.x + 1) / 2 * this.canvas.clientWidth, y: (1 - v.y) / 2 * this.canvas.clientHeight };
  }
  worldBox(part: Part) { return this.worldBoxes.get(part)!; }

  // ---------- frame ----------
  private settling = false;
  private frame(now: number) {

    if (this.turn) {
      const { start, end, tilt, t0 } = this.turn;
      const k = THREE.MathUtils.smootherstep(now - t0, 0, 620);
      const angle = start + (end - start) * k;
      const radius = this.camera.position.distanceTo(this.controls.target);
      this.camera.position.setFromSphericalCoords(radius, tilt + (Math.PI/2 - tilt)*k, angle)
        .add(this.controls.target);
      if (k >= 1) this.turn = null;
      this.dirty = true;
    }
    if (this.tween) {
      const k = THREE.MathUtils.clamp((now - this.tween.t0) / this.tween.ms,0,1);
      const e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      const start=this.tween.from.clone().sub(this.tween.tFrom);
      const end=this.tween.to.clone().sub(this.tween.tTo);
      const radius=THREE.MathUtils.lerp(start.length(),end.length(),e);
      const rotation=new THREE.Quaternion().setFromUnitVectors(start.normalize(),end.normalize());
      const q=new THREE.Quaternion().slerp(rotation,e);
      this.controls.target.lerpVectors(this.tween.tFrom, this.tween.tTo, e);
      this.camera.position.copy(start).applyQuaternion(q).multiplyScalar(radius).add(this.controls.target);
      if (k >= 1) this.tween = null;
      this.dirty = true;
    }
    const changed=this.controls.update();
    if (changed) this.dirty = true;
    if (this.fade) {
      const k=this.reducedMotion ? 1 : THREE.MathUtils.smootherstep(now-this.fade.start,0,360);
      this.surface.uniforms.reveal.value=THREE.MathUtils.lerp(this.fade.from,this.fade.to,k);
      if (k>=1) this.fade=null;
      this.dirty=true;
    }
    const u = this.surface.uniforms.sweep;
    const phase = this.reducedMotion ? 1 : THREE.MathUtils.clamp((now-this.sweepStart)/1450,0,1);
    if (u.value !== phase) { u.value = phase; this.dirty = true; }
    let animating = false;
    const H = this.canvas.clientHeight || 1;
    for (const m of this.markers) animating = m.update(now, this.camera, H, this.reducedMotion) || animating;
    if (animating) this.dirty = true;
    if (!this.dirty && !this.settling) return;
    this.dirty = false;
    // Coarser contours only at full-body distance during motion. Keep the
    // original at rest, in close-ups, in exports and for all raycasts.
    const skin=this.model?.layers.get("skin")?.[0];
    const detail=skin?.geometry;
    const moving=changed || this.turn || this.tween
      || this.previousPose.angleTo(this.camera.quaternion)>.0001;
    this.previousPose.copy(this.camera.quaternion);
    const proxy=skin?.visible && detail && moving && !this.focused &&
      this.camera.position.distanceTo(this.controls.target)>2.6 ? motionSkin.get(detail) : null;
    this.settling=!!proxy;
    if(skin && detail && proxy){
      skin.geometry=proxy;
      try { this.renderer.render(this.scene,this.camera); }
      finally { skin.geometry=detail; }
    } else this.renderer.render(this.scene, this.camera);
  }
  private previousPose=new THREE.Quaternion();
}
