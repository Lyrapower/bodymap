// Coordinate only the first model read with the existing offline installer.
// Records never wait on service worker registration or model downloads.
const FIRST_CONTROL_BUDGET_MS = 4000;
const REGISTER_GRACE_MS = 400;
let worker: ServiceWorkerContainer | undefined;
const unavailable = new AbortController();
const registrationSettled = new AbortController();
let registrationSucceeded = false;
function registrationFailed(error: unknown) {
  unavailable.abort();
  registrationSettled.abort();
  console.warn("offline cache unavailable", error);
}

export function registerOffline() {
  if (!import.meta.env.PROD || location.protocol === "file:") return;
  try {
    worker = navigator.serviceWorker;
    if (!worker) return;
    if (!worker.controller) {
      // The first controller warms optional static model bytes even if WebGL
      // is unavailable. A previously controlled page need not repeat warming.
      const warm = () => {
        if (!worker?.controller) return;
        worker.removeEventListener("controllerchange", warm);
        try { worker.controller.postMessage("relae:warm-model"); } catch { /* direct read still works */ }
      };
      worker.addEventListener("controllerchange", warm, { signal: unavailable.signal });
      warm();
    }
    const register = () => {
      try {
        void worker!.register("./sw.js").then(registration => {
          // A blocked browser may resolve register() with no registration.
          // Only a real active/waiting/installing worker merits the longer wait.
          registrationSucceeded = !!(registration?.installing || registration?.waiting || registration?.active);
          if (!registrationSucceeded) unavailable.abort();
          registrationSettled.abort();
        }).catch(registrationFailed);
      } catch (e) { registrationFailed(e); }
    };
    if (document.readyState === "complete") register();
    else addEventListener("load", register, { once: true });
  } catch (e) { registrationFailed(e); }
}

type ControllerSource = Pick<ServiceWorkerContainer, "controller" | "addEventListener" | "removeEventListener">;

// Resolve on control, cancellation, registration failure, or a fixed wall-clock
// budget. Do not leave listeners behind or extend the renderer's own deadline.
export function waitForControl(source: ControllerSource, attempt: AbortSignal,
    failed: AbortSignal, budgetMs = FIRST_CONTROL_BUDGET_MS): Promise<void> {
  try {
    if (source.controller || attempt.aborted || failed.aborted) return Promise.resolve();
  } catch { return Promise.resolve(); }
  return new Promise(resolve => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { source.removeEventListener("controllerchange", check); } catch { /* unavailable */ }
      attempt.removeEventListener("abort", finish);
      failed.removeEventListener("abort", finish);
      resolve();
    };
    const check = () => {
      try { if (source.controller) finish(); } catch { finish(); }
    };
    try {
      timer = setTimeout(finish, budgetMs);
      source.addEventListener("controllerchange", check);
      attempt.addEventListener("abort", finish, { once: true });
      failed.addEventListener("abort", finish, { once: true });
      if (attempt.aborted || failed.aborted) finish();
      else check();
    } catch { finish(); }
  });
}

export async function awaitModelWorker(signal: AbortSignal) {
  if (worker && !unavailable.signal.aborted) {
    const start = performance.now();
    // Some browsers block service workers without settling register(). Do
    // not penalize them with the full installer budget.
    if (!registrationSettled.signal.aborted)
      await waitForControl(worker, signal, registrationSettled.signal, REGISTER_GRACE_MS);
    if (registrationSucceeded && !signal.aborted)
      await waitForControl(worker, signal, unavailable.signal,
        Math.max(0, FIRST_CONTROL_BUDGET_MS - (performance.now() - start)));
  }
  signal.throwIfAborted();
}
