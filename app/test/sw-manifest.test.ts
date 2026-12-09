import { describe, expect, it } from "vitest";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
// @ts-ignore: plain .mjs build script
import { buildManifest, writeServiceWorker } from "../scripts/make-sw.mjs";

function fakeDist() {
  const d = mkdtempSync(join(tmpdir(), "relae-dist-"));
  mkdirSync(join(d, "assets")); mkdirSync(join(d, "model"));
  writeFileSync(join(d, "index.html"), "<html></html>");
  writeFileSync(join(d, "assets", "index-abc.js"), "console.log(1)");
  writeFileSync(join(d, "model", "body.glb"), "glb-bytes");
  writeFileSync(join(d, "model", "body.parts.json"), "{}");
  writeFileSync(join(d, "model", "placeholder.glb"), "x");
  writeFileSync(join(d, "og.png"), "png");
  return d;
}

describe("service worker manifest", () => {
  it("precaches the app and the body model, not the placeholder, the preview image or itself", () => {
    const d = fakeDist();
    writeFileSync(join(d, "sw.js"), "old");
    const { files } = buildManifest(d);
    expect(files).toEqual(["assets/index-abc.js", "index.html", "model/body.glb", "model/body.parts.json"]);
  });

  it("changes version when any precached byte changes, and only then", () => {
    const d = fakeDist();
    const a = buildManifest(d).version;
    expect(buildManifest(d).version).toBe(a);
    writeFileSync(join(d, "og.png"), "another preview"); // not precached
    expect(buildManifest(d).version).toBe(a);
    writeFileSync(join(d, "model", "body.glb"), "glb-bytes-v2");
    expect(buildManifest(d).version).not.toBe(a);
  });

  it("writes a worker with no placeholders left", () => {
    const d = fakeDist();
    const { version } = writeServiceWorker(d);
    const sw = readFileSync(join(d, "sw.js"), "utf8");
    expect(sw).toContain(`const VERSION = "${version}"`);
    expect(sw).not.toMatch(/__VERSION__|__FILES__/);
    expect(sw).toContain('"model/body.glb"');
  });

  it("refuses a folder that was never built", () => {
    const d = mkdtempSync(join(tmpdir(), "relae-empty-"));
    expect(() => buildManifest(d)).toThrow(/no index.html/);
  });
});
