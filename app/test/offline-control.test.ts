import { describe, expect, it, vi, afterEach } from "vitest";
import { waitForControl } from "../src/offline";

class Worker extends EventTarget {
  controller: ServiceWorker | null = null;
}
const signal = () => new AbortController();
afterEach(() => vi.useRealTimers());

describe("first control wait", () => {
  it("does not block an already controlled page", async () => {
    const w = new Worker();
    w.controller = {} as ServiceWorker;
    await waitForControl(w as ServiceWorkerContainer, signal().signal, signal().signal);
  });
  it("settles on control and removes listener/timer", async () => {
    vi.useFakeTimers();
    const w = new Worker();
    const remove = vi.spyOn(w, "removeEventListener");
    const promise = waitForControl(w as ServiceWorkerContainer, signal().signal, signal().signal);
    w.dispatchEvent(new Event("controllerchange")); // still not controlled
    expect(vi.getTimerCount()).toBe(1);
    w.controller = {} as ServiceWorker;
    w.dispatchEvent(new Event("controllerchange"));
    await promise;
    expect(remove).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });
  it("fixed deadline even on repeated events", async () => {
    vi.useFakeTimers();
    const w = new Worker();
    let completed = false;
    const p = waitForControl(w as ServiceWorkerContainer, signal().signal, signal().signal).then(() => { completed = true; });
    for (let i=0;i<3;i++) {
      await vi.advanceTimersByTimeAsync(1000);
      w.dispatchEvent(new Event("controllerchange"));
      expect(completed).toBe(false);
    }
    await vi.advanceTimersByTimeAsync(1000);
    await p;
    expect(completed).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
  it.each(["attempt","registration"])("settles on %s abort and cleans up", async which => {
    vi.useFakeTimers();
    const w = new Worker();
    const a = signal(), f = signal();
    const remove = vi.spyOn(w, "removeEventListener");
    const p = waitForControl(w as ServiceWorkerContainer, a.signal, f.signal);
    (which==="attempt"?a:f).abort();
    await p;
    expect(remove).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });
  it("degrades safely for an inaccessible controller getter", async () => {
    const w = { get controller(): ServiceWorker | null { throw Error("disabled"); } } as ServiceWorkerContainer;
    await waitForControl(w, signal().signal, signal().signal);
  });
  it("removes timer when event subscription throws", async () => {
    vi.useFakeTimers();
    const w = new Worker();
    vi.spyOn(w, "addEventListener").mockImplementation(() => { throw Error("disabled"); });
    await waitForControl(w as ServiceWorkerContainer, signal().signal, signal().signal);
    expect(vi.getTimerCount()).toBe(0);
  });
});
