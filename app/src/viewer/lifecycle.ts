import { modelSources } from "../config";
import type { BodyModel } from "../body/model";
import type { Viewer } from "./viewer";

export type RenderPhase = "loading" | "ready" | "unavailable" | "model-error" | "runtime-error" | "lost";
interface Hooks {
  phase: (phase: RenderPhase) => void;
  attach: (view: Viewer) => void;
  progress: (event: ProgressEvent) => void;
}

// One owner per canvas. Invalidate the attempt before disposing it: late fetches,
// progress events, and frames from retired viewers cannot publish into the UI.
export class RenderSession {
  private current?: Viewer;
  private attempt?: AbortController;
  private model?: BodyModel;
  private phase?: RenderPhase;
  private timer?: number;
  private events = new AbortController();

  constructor(public canvas: HTMLCanvasElement, private hooks: Hooks) {
    this.listen();
  }

  private listen() {
    const opts = { signal: this.events.signal };
    this.canvas.addEventListener("webglcontextlost", event => {
      event.preventDefault();
      this.stop("lost");
    }, opts);
    this.canvas.addEventListener("webglcontextrestored", () => {
      if (this.phase === "lost") void this.start();
    }, opts);
  }

  private stop(phase: RenderPhase) {
    clearTimeout(this.timer);
    this.attempt?.abort();
    this.attempt = undefined;
    const old = this.current;
    this.current = undefined;
    this.phase = phase;
    // Restore the records-only UI even if the graphics driver fails during teardown.
    try { old?.dispose(); } catch { /* already detached */ }
    this.hooks.phase(phase);
  }

  fail() { this.stop("unavailable"); }

  retry() {
    if (this.phase === "loading" || this.phase === "ready") return;
    // Browsers can cache a rejected ES module import for this document.
    if (this.phase === "runtime-error") { location.reload(); return; }
    if (this.phase === "lost" || this.phase === "unavailable") {
      this.events.abort();
      this.events = new AbortController();
      const next = this.canvas.cloneNode(false) as HTMLCanvasElement;
      next.removeAttribute("data-engine");
      this.canvas.replaceWith(next);
      this.canvas = next;
      this.listen();
    }
    void this.start();
  }

  async start() {
    this.stop("loading");
    const job = this.attempt = new AbortController();
    const { signal } = job;
    let reason: RenderPhase = "unavailable";
    this.timer = window.setTimeout(() => { if (!signal.aborted) this.stop(reason); }, 30000);
    try {
      const gl = this.canvas.getContext("webgl2", { alpha: true, antialias: true, powerPreference: "high-performance" });
      if (!gl || gl.isContextLost()) { this.stop(gl ? "lost" : "unavailable"); return; }
      reason = "runtime-error";
      const { Viewer, loadBody } = await import("./runtime");
      if (signal.aborted) return;
      reason = "unavailable";
      const view = new Viewer(this.canvas, gl);
      if (signal.aborted) { view.dispose(); return; }
      this.current = view;
      reason = "model-error";
      if (!this.model) {
        const source = modelSources(signal);
        const model = await loadBody(source.url, source.parts, ev => {
          if (!signal.aborted) this.hooks.progress(ev);
        }, signal);
        if (signal.aborted) return;
        this.model = model;
      }
      view.setModel(this.model);
      reason = "unavailable";
      this.hooks.attach(view);
      if (signal.aborted) return;
      view.start(() => { if (this.current === view) this.fail(); });
      if (signal.aborted) return;
      clearTimeout(this.timer);
      job.abort(); // release temporary URLs and any loader callbacks, keep the live viewer
      this.attempt = undefined;
      this.phase = "ready";
      this.hooks.phase("ready");
    } catch {
      if (!signal.aborted) {
        if (reason === "model-error") this.model = undefined;
        this.stop(reason);
      }
    }
  }
}
