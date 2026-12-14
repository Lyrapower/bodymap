import { defineConfig } from "vite";
import { readFileSync } from "node:fs";

// The optional renderer must resolve stored locations even if the network
// sidecar is unavailable. Derive this index from the same files the build serves.
function partIndex(name: string) {
  const path = new URL(`./public/model/${name}.parts.json`, import.meta.url);
  const { nodes, model_version } = JSON.parse(readFileSync(path, "utf8"));
  return { nodes, model_version };
}

// core/ lives one level up and is read-only for the app (owned by 钉).
export default defineConfig({
  base: "./",
  define: {
    __RELAE_INDEX__: JSON.stringify({ body: partIndex("body"), placeholder: partIndex("placeholder") }),
  },
  server: { host: true, fs: { allow: [".."] } },
  preview: { host: true },
  build: { target: "es2022", assetsInlineLimit: 0, chunkSizeWarningLimit: 900 },
  test: { include: ["test/**/*.test.ts"] },
} as any);
