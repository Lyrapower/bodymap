// Merge assets/model/labels.json (localized names) into a parts file's labels. Idempotent; run after editing labels.json.
//   node scripts/merge-labels.mjs public/model/body.parts.json
import { readFileSync, writeFileSync } from "node:fs";
const partsPath = process.argv[2] ?? "public/model/body.parts.json";
const labels = JSON.parse(readFileSync(new URL("../../assets/model/labels.json", import.meta.url), "utf8"));
const parts = JSON.parse(readFileSync(partsPath, "utf8"));
parts.labels ??= {};
let n = 0;
for (const id of new Set(Object.values(parts.nodes).map((x) => x.part_id))) {
  const l = labels[id]; if (!l) continue;
  const cur = parts.labels[id] ?? {};
  // labels.json is the curated source: its zh always wins, so a correction there reaches the app (an older
  // Chinese name already in the parts file is not kept). en keeps the model's own name when there is one.
  const next = { ...cur, ...l, en: cur.en ?? l.en };
  if (Object.keys(next).some(k => next[k] !== cur[k])) { parts.labels[id] = next; n++; }
}
writeFileSync(partsPath, JSON.stringify(parts, null, 1) + "\n");
console.log(`merged ${n} labels into ${partsPath}`);
