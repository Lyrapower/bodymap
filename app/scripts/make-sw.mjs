// After `vite build`: list dist/, hash it, and write dist/sw.js from scripts/sw.template.js.
// The version is a hash of every precached file's path and bytes, so any change ships a new worker
// and the old cache is dropped on activate.
//   node scripts/make-sw.mjs [distDir]
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

// Not precached: the worker itself, the social preview image, and the placeholder model the app does not load.
const SKIP = [/^sw\.js$/, /^og\.png$/, /^model\/placeholder\./];

function walk(dir, root = dir, out = []) {
  for (const name of readdirSync(dir).sort()) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, root, out);
    else out.push(relative(root, p).split(sep).join("/"));
  }
  return out;
}

export function buildManifest(dist) {
  const files = walk(dist).filter((f) => !SKIP.some((re) => re.test(f)));
  if (!files.includes("index.html")) throw new Error(`no index.html in ${dist}: run vite build first`);
  const h = createHash("sha256");
  for (const f of files) h.update(f).update("\0").update(readFileSync(join(dist, f))).update("\0");
  return { version: h.digest("hex").slice(0, 16), files };
}

export function writeServiceWorker(dist) {
  const { version, files } = buildManifest(dist);
  const tpl = readFileSync(new URL("./sw.template.js", import.meta.url), "utf8");
  const hashes = Object.fromEntries(files.map(f =>
    [f, createHash("sha256").update(readFileSync(join(dist, f))).digest("base64")]));
  if (!tpl.includes("__VERSION__") || !tpl.includes("__FILES__") || !tpl.includes("__HASHES__")) throw new Error("sw.template.js lost its placeholders");
  writeFileSync(join(dist, "sw.js"), tpl.replace("__VERSION__", version).replace("__FILES__", JSON.stringify(files)).replace("__HASHES__", JSON.stringify(hashes)));
  return { version, files };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const dist = process.argv[2] || fileURLToPath(new URL("../dist", import.meta.url));
  const { version, files } = writeServiceWorker(dist);
  const bytes = files.reduce((n, f) => n + statSync(join(dist, f)).size, 0);
  console.log(`sw.js ${version}: ${files.length} files, ${(bytes / 1048576).toFixed(1)} MiB listed for offline caching`);
}
