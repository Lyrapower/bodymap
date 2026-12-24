// Exercise the built viewer and the real packed GLB, including printed surface projections.
import { chromium } from "playwright-core";
import { preview } from "vite";
import assert from "node:assert/strict";

const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH,
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  await page.goto(server.resolvedUrls.local[0] + "?e2e");
  await page.waitForSelector('html[data-ready="1"]', {timeout: 90000});
  await page.waitForFunction(() => !window.__bodymap.viewer.tween);
  const result = await page.evaluate(() => {
    const v = window.__bodymap.viewer;
    const rows = [];
    for (const side of ["left", "right"]) {
      const suffix = side[0];
      for (const [label, id, layer] of [
        ["Hip bone", "hip_bone", "bone"],
        ["Tibia", "tibia_bone", "bone"],
        ["Subcutaneous bursa of tuberosity of tibia", "subcutaneous_bursa_of_tuberosity_of_tibia", "muscle"],
      ]) {
        const part = v.model.parts.find(p => p.nodeName === label + "." + suffix);
        if (part.info.part_id !== id || part.info.side !== side || part.info.layer !== layer ||
            part.info.envelope !== (layer === "muscle")) throw Error(part.nodeName);
        const loc = {part_id:id, side, local:[0.5,0.5,0.5], depth:layer};
        const mark = location => ({location, shape:"point", intensity:5});
        v.showMarks([mark(loc)]);
        if (v.picks[0]?.part !== part) throw Error("wrong frame " + id);
        if (layer === "bone") {
          const old = {...loc, part_id:id.split("_")[0]};
          v.showMarks([mark(old)]);
          if (v.picks[0]?.part !== part || !v.locationToWorld(old,"skin")) throw Error("legacy " + id);
        }
        v.setLayer(layer,true);
        for (const other of ["skin","muscle","bone"]) if (other !== layer) v.setLayer(other,false);
        const pos = part.meshes[0].geometry.attributes.position;
        let pick;
        for (let i=0;i<pos.count;i+=Math.max(1,Math.floor(pos.count/100))) {
          const pt = part.box.min.clone().fromBufferAttribute(pos,i)
            .applyMatrix4(part.meshes[0].matrixWorld).project(v.camera);
          const hit = v.pickAt((pt.x+1)*v.canvas.clientWidth/2,(1-pt.y)*v.canvas.clientHeight/2);
          if (hit?.surfacePart === part) { pick=hit; break; }
        }
        if (!pick || pick.location.side !== side || (layer === "bone" && pick.part !== part))
          throw Error("ray " + part.nodeName);
        if (layer === "muscle" && (pick.part.info.envelope || pick.part === part))
          throw Error("expected a solid behind this envelope");
        v.showMarks([mark(pick.location)]);
        if (v.picks[0]?.part !== pick.part) throw Error("round trip " + id);
        rows.push([part.nodeName,pick.location.part_id]);
      }
      for (const depth of ["skin","muscle","deep"]) {
        const loc = {part_id:"tibia",side,depth,local:[0.5,0.5,0.5]};
        const valid = {location:{...loc,depth:"bone"},shape:"point",intensity:7};
        const ambiguous = {...valid,location:loc};
        for (const marks of [[ambiguous,valid],[valid,ambiguous]]) {
          v.showMarks(marks);
          if (v.picks.length !== 1 || v.picks[0].part.info.part_id !== "tibia_bone")
            throw Error("mixed legacy marks");
        }
        if (v.locationToWorld(loc) || v.locationToWorld(loc,"skin")) throw Error("ambiguous frame");
      }
    }
    return rows;
  });
  console.log(result);
  assert.equal(result.length,6);
} finally {
  await browser.close();
  server.httpServer.close();
}
