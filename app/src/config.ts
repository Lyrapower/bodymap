// Which body model the app loads. body.glb / body.parts.json come from assets/model/export_zanatomy.py (Z-Anatomy,
// CC BY-SA 4.0). The placeholder stays in public/model/ and is one line away.
const base = import.meta.env.BASE_URL;
// export const MODEL = { url: `${base}model/placeholder.glb`, parts: `${base}model/placeholder.parts.json`, placeholder: true };
export const MODEL = { url: `${base}model/body.glb`, parts: `${base}model/body.parts.json`, placeholder: false };

// A malformed single-file attachment must not prevent opening local records.
// Keep the embedded source for retries. Each attempt owns both of its temporary URLs.
export function modelSources(signal: AbortSignal) {
  if (location.protocol !== "file:") return MODEL;
  function embedded(id: string, type: string) {
    const data = document.getElementById(id)?.textContent;
    if (!data) throw Error("Missing embedded asset");
    const bytes = Uint8Array.from(atob(data), c => c.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], { type }));
    signal.addEventListener("abort", () => URL.revokeObjectURL(url), { once: true });
    return url;
  }
  return { url: embedded("embedded-body", "model/gltf-binary"), parts: embedded("embedded-labels", "application/json") };
}
