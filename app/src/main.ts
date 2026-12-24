import "./style.css";
import labels from "../../assets/model/labels.json";
import { durationMin } from "../../core/export/export.mjs";
import { t, getLocale, setLocale, onLocale, type Locale } from "./i18n";
import { RenderSession, type RenderPhase } from "./viewer/lifecycle";
import { displayPart, type Depth } from "./body/naming";
import type { Viewer, Pick, ViewPreset } from "./viewer/viewer";
import { MODEL } from "./config";
import { $, h, tx, btn, chip, setPressed, slider, refreshText, isOn, projectLink } from "./dom";
import { fmtTime, fmtDuration } from "./format";
import { isoLocal, clean, type Rec, type Mark, type Shape } from "./records";
import { state } from "./state";
import { openSheet, closeAllSheets } from "./ui/sheet";
import { openEpisodeDetails, openMarkDetails, openVisitForm } from "./ui/forms";
import { buildTimeline } from "./ui/timeline";
import { buildHistory, openDetail } from "./ui/history";
import { openMore } from "./ui/exports";

const APP_VERSION = "0.2.0";

// ---------- layout ----------
const app = $("#app");
let canvas = h("canvas", { id: "scene", "data-t-aria": "mark.tap_hint", role: "img" }) as HTMLCanvasElement;
const langBtn = h("button", { class: "lang", type: "button" });
const header = h("header", { class: "top" },
  h("div", { class: "brand" }, tx("app", "h1"), tx("tagline", "p")),
  langBtn);
const status = h("div", { class: "status", role: "status" }, tx("records.loading"));
const recovery = h("div", { class: "recovery" }, status);
const root = document.documentElement;
root.dataset.records = "loading";
root.dataset.renderer = "idle";
const hint = h("div", { class: "hint", "aria-hidden": "true" }, tx("mark.tap_hint"));
const readout = h("div", { class: "readout", hidden: "" });
const shapeRow = h("div", { class: "row shape-row", hidden: "" });
const recordRow = h("div", { class: "record-row" });
const layerRow = h("div", { class: "chips", role: "group" });
const viewRow = h("div", { class: "chips", role: "radiogroup" });
const motion = h("input", { type: "checkbox", id: "reduced" }) as HTMLInputElement;
const motionSwitch = h("label", { class: "switch", for: "reduced" }, motion, h("span", { class: "knob", "aria-hidden": "true" }), tx("settings.reduced_motion"));
const tabs = h("nav", { class: "tabs", role: "tablist" });
const panel = h("section", { class: "panel" },
  readout, shapeRow, recordRow,
  h("div", { class: "row layer-row" }, tx("layer", "span", { class: "label" }), layerRow, motionSwitch));
const flip = h("button", { class: "flip", type: "button", "data-t-aria": "view.flip" },
  h("span", { "aria-hidden": "true" }, "↻"), "180°");
const viewDock = h("div", { class: "view-dock" }, viewRow, flip);
const footer = h("footer", { class: "foot-note" }, tx("footer.record_only", "p"), tx("footer.emergency", "p"), h("p", { class: "project-credit" }, projectLink("project.source", "project-home"), " · ", tx("built_with", "span", { class: "built" })));
const placeholderTag = h("span", { class: "tag", hidden: "" }, tx("model.placeholder"));
header.querySelector(".brand")!.append(placeholderTag);
const dock = h("div", { class: "dock" }, hint, panel, footer, tabs);
const finishes = h("div", {class:"finishes",role:"group","data-t-aria":"surface.title"});
const compact = h("button", {
  class:"compact", type:"button", hidden:"", "aria-pressed":"false", "data-t-aria":"view.compact"
}, "⛶");
let compactRecord: string | undefined;
function compactPanel(on: boolean) {
  compact.setAttribute("aria-pressed", String(on));
  panel.classList.toggle("compact-panel", on);
  compact.textContent = on ? "☰" : "⛶";
}
compact.addEventListener("click", () => compactPanel(!panel.classList.contains("compact-panel")));
const halo = h("div", {class:"halo","aria-hidden":"true"});
const progress = h("progress", {"data-t-aria":"model.loading"}) as HTMLProgressElement;
app.append(halo, canvas, header, recovery, finishes, compact, viewDock, dock);

// A published viewer always has a model. The records UI never waits for one.
let viewer: Viewer | undefined;
let finish = 0;
let layers: Depth[] = [];
let preset: ViewPreset = "full";
const focusButton = h("button",{class:"focus-mark",type:"button"}) as HTMLButtonElement;
function syncFocus(){
  const last=state.current?.marks?.at(-1)?.location;
  focusButton.disabled=!last || !viewer?.isVisible(last.depth) || !viewer.savedPart(last);
  focusButton.setAttribute("aria-pressed",String(!!viewer?.isFocused));
  focusButton.title=t("view.focusMark");
  focusButton.setAttribute("aria-label",focusButton.title);
  app.classList.toggle("zoomed",!!viewer?.isFocused);
}
function resetFocus(animate=true){
  preset = "full";
  viewer?.frameView("full",animate);
  viewRow.querySelectorAll("button").forEach(x=>setPressed(x,x.dataset.view==="full"));
}
focusButton.addEventListener("click",()=>viewer?.isFocused ? resetFocus() : viewer?.focusLast());
flip.addEventListener("click", () => {
  if (!viewer) return;
  if (viewer.isFocused) resetFocus(false);
  viewer.flip();
});

for (const [i, name] of ["tide","lines","pearl"].entries()) {
  const b = h("button", {type:"button","data-finish":name,"data-t-aria":"surface."+name,
    "aria-pressed":String(i===0)});
  b.addEventListener("click", () => {
    if (!viewer) return;
    finish = i;
    for (const el of finishes.children) el.setAttribute("aria-pressed",String(el===b));
    viewer.setFinish(i);
  });
  finishes.append(b);
}

// ---------- language ----------
function paintLang() { langBtn.textContent = getLocale() === "zh" ? t("lang.en") : t("lang.zh"); }
langBtn.addEventListener("click", () => setLocale((getLocale() === "zh" ? "en" : "zh") as Locale));
onLocale(() => { refreshText(); paintLang(); document.title = t("project.title"); renderRecordRow(); renderReadout(); });
setLocale(getLocale());

// ---------- reduced motion ----------
const mq = window.matchMedia?.("(prefers-reduced-motion: reduce)");
let reduced = mq?.matches ?? false;
try { const s = localStorage.getItem("bodymap.reducedMotion"); if (s !== null) reduced = s === "1"; } catch { /* ignore */ }
motion.checked = reduced;
document.documentElement.classList.toggle("reduced", reduced);
motion.addEventListener("change", () => {
  viewer?.setReducedMotion(motion.checked);
  document.documentElement.classList.toggle("reduced", motion.checked);
  try { localStorage.setItem("bodymap.reducedMotion", motion.checked ? "1" : "0"); } catch { /* ignore */ }
});

// ---------- insets ----------
function measure() {
  if (!viewer) return;
  const H = window.innerHeight;
  const wide = window.innerWidth >= 760;
  const top = header.getBoundingClientRect().bottom + 4, hintTop = hint.getBoundingClientRect().top;
  const reserved = wide ? window.innerWidth - dock.getBoundingClientRect().left : 0;
  const bottom = wide ? 56 : H - hintTop + 6;
  try { viewer.setInsets(top, bottom, reserved); } catch { session.fail(); return; }
  canvas.style.setProperty("--stage-top",top+"px");
  canvas.style.setProperty("--stage-bottom",bottom+"px");
  canvas.style.setProperty("--stage-right",reserved+"px");
  halo.style.left = (window.innerWidth-reserved)/2+"px";
  viewDock.classList.toggle("short", !wide && hintTop-top < 200);
  const centre = wide ? H/2 : (top+hintTop)/2;
  halo.style.top = finishes.style.top = centre+"px";
  halo.style.height = Math.max(0,(wide ? H-120 : hintTop-top)*.966)+"px";
  const room = hintTop - top;
  compact.style.top = top+"px";
  finishes.hidden = !wide && room < (compact.hidden ? 180 : 250);
  // the view presets float in the free area, never over the panel
  viewDock.style.top = wide ? "50%" : `${Math.round((top + hintTop) / 2)}px`;
}
// Watch the whole dock, not just the panel: the footer wraps to more lines in some languages, which moves the hint
// without resizing the panel, and the body must still re-frame above it.
if (typeof ResizeObserver !== "undefined") {
  const insetsWatch = new ResizeObserver(measure);
  for (const element of [header, panel, dock]) insetsWatch.observe(element);
}
window.addEventListener("resize", measure);

// ---------- records on the body ----------
// Read labels in the records bundle even if the runtime or its sidecar is unavailable.
const partLabel = (id: string) => displayPart(labels, id, getLocale());
const marksKey = (ms: Mark[]) => JSON.stringify(ms.map((m) => [m.location.part_id, m.location.side, m.location.depth, m.location.local, m.shape, m.radius ?? 0, m.to?.part_id ?? ""]));
let shownKey = marksKey([]);
let pendingTo = false; // next tap sets where the last mark goes
let saveT: number | undefined;

function syncBody() {
  const cur = state.current;
  const marks = cur?.marks ?? [];
  const active = viewer;
  if (active) {
    try {
      const key = marksKey(marks);
      // An unresolved historical mark has no marker. Never apply its index to a neighbour.
      if (key !== shownKey || marks.length !== active.markers.length) { active.showMarks(marks); shownKey = key; }
      else marks.forEach((m, i) => active.styleMark(i, m));
    } catch { session.fail(); }
  }
  hint.classList.toggle("gone", marks.length > 0 && !pendingTo);
  hint.querySelector("[data-t]")!.setAttribute("data-t", pendingTo ? "mark.to_hint" : cur ? "open_record_hint" : "mark.tap_hint");
  refreshText(hint);
  renderReadout(); renderRecordRow();
}
state.onChange(syncBody);

async function onPick(source: Viewer, p: Pick) {
  if (source !== viewer || source.renderer.getContext().isContextLost()) return;
  const cur = state.current;
  const loc = { ...p.location };
  if (pendingTo && cur?.marks?.length) {
    // the tap names where the last mark goes; the extra marker the viewer just placed is replaced by a link
    viewer.removeMark(viewer.markers.length - 1);
    const marks = cur.marks.map((m) => ({ ...m }));
    marks[marks.length - 1].to = loc;
    pendingTo = false;
    shownKey = ""; // force redraw with the link
    await state.setMarks(cur, marks);
    return;
  }
  const mark: Mark = { location: loc, shape: "point", intensity: 5 };
  if (cur) {
    if ((cur.marks?.length ?? 0) >= 12) { viewer.removeMark(viewer.markers.length - 1); return; }
    const marks = [...(cur.marks ?? []), mark];
    shownKey = marksKey(marks);
    // A quick record may predate the model. Stamp its first spatial revision
    // only, preserving the unmarked original and any prior spatial provenance.
    if (!cur.marks?.length) await state.update(cur, { marks, model_version: state.modelVersion });
    else await state.setMarks(cur, marks);
  } else {
    shownKey = marksKey([mark]);
    const r = await state.add("episode", { marks: [mark] });
    state.setCurrent(r.id);
  }
}

async function patchLastMark(patch: Partial<Mark>) {
  const cur = state.current; if (!viewer || !cur?.marks?.length) return;
  const marks = cur.marks.map((m) => ({ ...m }));
  const i = marks.length - 1;
  marks[i] = clean({ ...marks[i], ...patch });
  if (patch.shape && patch.shape !== "line" && patch.shape !== "radiating") delete marks[i].to;
  if (patch.shape && patch.shape !== "patch" && patch.shape !== "radiating") delete marks[i].radius;
  shownKey = marksKey(marks); // style only, no redraw
  if (viewer.markers.length === marks.length) viewer.styleMark(i, marks[i]);
  else viewer.showMarks(marks);
  clearTimeout(saveT);
  // A delayed edit can outlive its viewer. Never resurrect a deleted episode
  // or replace marks that have since changed from another edit.
  saveT = window.setTimeout(() => {
    if (!state.byId(cur.id)) return;
    const latest = state.latest(cur);
    if (JSON.stringify(latest.marks) === JSON.stringify(cur.marks)) void state.setMarks(latest, marks);
  }, 250);
}

// ---------- readout + mark editor ----------
function renderReadout() {
  const cur = state.current;
  const m = viewer && cur?.marks?.[cur.marks.length - 1];
  if (compactRecord !== cur?.id || !m) compactPanel(false);
  compactRecord = cur?.id;
  compact.hidden = !m;
  if (m && readout.hidden) requestAnimationFrame(measure);
  if (!m) {
    readout.hidden = true; shapeRow.hidden = true;
    readout.replaceChildren(); shapeRow.replaceChildren();
    return;
  }
  const l = m.location;
  readout.hidden = false; shapeRow.hidden = false;
  syncFocus();
  readout.dataset.partId = l.part_id; readout.dataset.side = l.side; readout.dataset.depth = l.depth; readout.dataset.view = l.view ?? "";
  const intensity = slider({ labelKey: "intensity", min: 0, max: 10, value: m.intensity, onInput: (v) => patchLastMark({ intensity: v ?? 5 }), name: "intensity" });
  const remove = h("button", { type: "button", class: "btn small quiet icon", "aria-label": t("mark.remove"), "data-t-aria": "mark.remove" }, "×");
  remove.addEventListener("click", async () => { if (!viewer) return; const c = state.current!; const marks = c.marks!.slice(0, -1); pendingTo = false; shownKey = ""; await state.setMarks(c, marks); });
  readout.replaceChildren(
    h("div", { class: "where" },
      focusButton,
      h("strong", {}, partLabel(l.part_id)),
      h("span", { class: "meta" }, `${t("side." + l.side)} · ${t("depth." + l.depth)}`),
      h("code", { class: "coord", hidden: "" }, l.local.map((v) => v.toFixed(2)).join(" ")),
      h("span", { class: "spacer" }),
      btn("feels_like", () => openMarkDetails(state.current!, state.current!.marks!.length - 1, () => { if (viewer) { pendingTo = true; syncBody(); } }), "btn small"),
      remove),
    intensity);
  const shapes: Shape[] = ["point", "patch", "line", "radiating"];
  shapeRow.replaceChildren(
    h("div", { class: "chips", role: "radiogroup" }, ...shapes.map((sh) => chip("shape." + sh, m.shape === sh, () => {
      patchLastMark({ shape: sh, ...(sh === "patch" || sh === "radiating" ? { radius: m.radius ?? 0.3 } : {}) });
      if ((sh === "line" || sh === "radiating") && !m.to) { pendingTo = true; syncBody(); }
      else pendingTo = false;
    }, "radio"))));
}

// ---------- current record row ----------
function renderRecordRow() {
  if (root.dataset.records !== "ready") return;
  const cur = state.current;
  recordRow.replaceChildren();
  if (!cur) {
    recordRow.append(
      btn("quick", async () => { shownKey = marksKey([]); const r = await state.add("episode", { marks: [] }); state.setCurrent(r.id); }, "btn now"),
      h("div", { class: "quick-side" }, tx("quick_hint", "p", { class: "muted" }), btn("visit", () => openVisitForm(), "btn small quiet")));
    return;
  }
  const dur = fmtDuration(durationMin(cur));
  const line = h("div", { class: "rec-line" },
    h("span", { class: "rec-time" }, fmtTime(cur.started_at)),
    h("span", { class: "rec-state" }, cur.ended_at ? `${t("ended")} · ${dur ?? ""}` : t("still")));
  const acts = h("div", { class: "rec-actions" });
  if (!cur.ended_at) acts.append(btn("ended", () => state.update(cur, { ended_at: isoLocal() }), "btn small primary"));
  acts.append(btn("details", () => openEpisodeDetails(cur), "btn small"));
  acts.append(btn("new_record", () => { pendingTo = false; state.setCurrent(null); }, "btn small quiet"));
  recordRow.append(line, acts);
}

// ---------- chips ----------
function buildChips(view: Viewer) {
  layerRow.replaceChildren(...view.layers().map((l: Depth) => {
    const b = chip("depth." + l, view.isVisible(l), (b2) => {
      if (view !== viewer) return;
      const want = !isOn(b2);
      if (view.setLayer(l, want)) {
        layers = view.layers().filter(layer => view.isVisible(layer));
        setPressed(b2, want); syncFocus();
      }
      else { b2.classList.remove("nudge"); void b2.offsetWidth; b2.classList.add("nudge"); }
    });
    b.dataset.layer = l;
    return b;
  }));
  const views: ViewPreset[] = ["full", "upper", "lower"];
  viewRow.replaceChildren(...views.map((v) => {
    const b = chip("view." + v, v === preset, () => {
      if (view !== viewer) return;
      preset = v;
      viewRow.querySelectorAll("button").forEach((x) => setPressed(x as HTMLButtonElement, x === b));
      view.frameView(v);
    }, "radio");
    b.dataset.view = v;
    return b;
  }));
}

// ---------- tabs ----------
const hooks = {
  partLabel,
  partLabels: () => labels,
  canShow: () => !!viewer,
  showOnBody: (r: Rec) => { if (!viewer) return; state.setCurrent(r.id); selectTab("tab.map"); },
  snapshot: (marks: Mark[], az: number) => { try { return viewer && !viewer.renderer.getContext().isContextLost() ? viewer.snapshot(marks, az) : null; } catch { return null; } },
  modelVersion: () => state.modelVersion,
  version: APP_VERSION,
};
function openTimeline() {
  const body = h("div", { class: "form" });
  const render = () => body.replaceChildren(buildTimeline(state.effective, { width: Math.min(window.innerWidth - 32, 760), onPick: (id) => { const r = state.byId(id); if (r) openDetail(r, hooks); } }));
  render();
  const off = state.onChange(render);
  openSheet("timeline", body, { onClose: off });
}
function openHistory() {
  const body = h("div", { class: "form" });
  const render = () => body.replaceChildren(buildHistory(hooks));
  render();
  const off = state.onChange(render);
  openSheet("history", body, { onClose: off });
}
const tabDefs: [string, () => void][] = [
  ["tab.map", () => closeAllSheets()],
  ["tab.timeline", () => { closeAllSheets(); openTimeline(); }],
  ["tab.history", () => { closeAllSheets(); openHistory(); }],
  ["tab.more", () => { closeAllSheets(); openMore({ ...hooks, partLabels: hooks.partLabels() }); }],
];
const tabBtns = tabDefs.map(([key, fn]) => { const b = tx(key, "button", { type: "button", class: "tab", role: "tab", "aria-selected": String(key === "tab.map") }); b.addEventListener("click", () => { fn(); selectTab(key); }); return b; });
function selectTab(key: string) { tabBtns.forEach((x) => x.setAttribute("aria-selected", String(x.dataset.t === key))); }
tabs.append(...tabBtns);
function lockRecords(lock: boolean) { for (const b of tabBtns) (b as HTMLButtonElement).disabled = lock; }
lockRecords(true);

// ---------- independent startup and recovery ----------
let t0 = 0;
function phase(next: RenderPhase) {
  canvas = session.canvas;
  root.dataset.renderer = next;
  const live = next === "ready";
  recovery.hidden = live;
  placeholderTag.hidden = !live || !MODEL.placeholder;
  app.querySelectorAll<HTMLButtonElement>('[data-t="on_body"],[data-t="mark.to_hint"]').forEach(b => b.disabled = !live);
  if (live) {
    state.modelVersion = viewer?.model?.modelVersion ?? "unknown";
    root.dataset.ready = "1";
    root.dataset.loadMs = String(Math.round(performance.now() - t0));
    return;
  }
  delete root.dataset.ready;
  delete root.dataset.loadMs;
  viewer = undefined;
  shownKey = "";
  pendingTo = false;
  layerRow.replaceChildren();
  viewRow.replaceChildren();
  syncFocus();
  renderReadout();
  const loading = next === "loading";
  status.classList.toggle("failed", !loading);
  recovery.replaceChildren(status);
  if (loading) {
    t0 = performance.now();
    progress.removeAttribute("value");
    status.replaceChildren(tx("model.loading"), progress);
    return;
  }
  status.replaceChildren(tx(next === "model-error" ? "model.failed" : next === "lost" ? "body.lost" : "body.unavailable"));
  recovery.append(tx("records.available", "p"),
    h("div", { class: "row" },
      btn("tab.history.open", () => tabBtns.find(b => b.dataset.t === "tab.history")?.click(), "btn primary"),
      btn(next === "runtime-error" ? "body.reload" : "body.retry", () => session.retry(), "btn retry-3d")));
}

let session: RenderSession;
function startRenderer() {
  session = new RenderSession(canvas, {
    phase,
    progress(ev) {
      if (ev.lengthComputable && ev.total > 0 && ev.loaded < ev.total) progress.value = ev.loaded / ev.total;
      else progress.removeAttribute("value");
    },
    attach(view) {
      viewer = view;
      view.onPick = p => onPick(view, p);
      view.onFocusChange = syncFocus;
      view.setReducedMotion(motion.checked);
      view.setFinish(finish);
      for (const layer of layers) view.setLayer(layer, true);
      if (layers.length && !layers.includes("skin")) view.setLayer("skin", false);
      root.dataset.renderer = "starting"; // use final layout for the first frame
      buildChips(view);
      syncBody();
      measure();
      if (viewer === view) view.frameView(preset, false);
    },
  });
  void session.start();
}

async function openRecords() {
  try { await state.load(); }
  catch {
    root.dataset.records = "error";
    status.replaceChildren(tx("records.failed"));
    recovery.append(btn("body.reload", () => location.reload()));
    return;
  }
  root.dataset.records = "ready";
  lockRecords(false);
  renderRecordRow();
  startRenderer();
}

// ---------- offline ----------
// Production builds ship dist/sw.js (scripts/make-sw.mjs). It caches the app and the body model so the page opens
// without a network after the first visit; records stay in IndexedDB either way.
if (import.meta.env.PROD && location.protocol!=="file:" && "serviceWorker" in navigator) {
  addEventListener("load", () => { navigator.serviceWorker.register("./sw.js").catch((e) => console.warn("offline cache unavailable", e)); });
}

// Test helpers are for loopback previews only. Never expose a store or viewer on hosted builds or file://.
if (["localhost", "127.0.0.1", "[::1]"].includes(location.hostname)
    && new URLSearchParams(location.search).has("e2e")) {
  (window as any).__bodymap = {
    get viewer() { return viewer; }, state,
    drawCalls: () => viewer?.renderer.info.render.calls ?? 0,
    screenOf: (x: number, y: number, z: number) => viewer?.screenOf(x, y, z),
    faceAzimuth: (r: number) => viewer?.faceAzimuth(r),
    picks: () => viewer?.picks.map((p) => {
      const back = viewer?.locationToWorld(p.location);
      return { location: p.location, point: p.point.toArray(), surfaceLayer: p.surfacePart.info.layer, roundTripMm: back ? back.point.distanceTo(p.point) * 1000 : null };
    }),
    breath: () => viewer?.markers.map((m) => m.mesh.material.uniforms.uBreath.value as number),
    cameraTarget: () => viewer?.controls.target.toArray(),
    modelVersion: () => viewer?.model?.modelVersion,
    records: () => state.all,
    effective: () => state.effective,
    current: () => state.current,
    snapshot: (az: number) => viewer?.snapshot(state.current?.marks ?? [], az, 300, 450),
  };
}

void openRecords();
