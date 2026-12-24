"""Replay the exporter on each original name retained in the production index."""
import json
from pathlib import Path
from export_zanatomy import ENVELOPE, grouping_id, parse_name

root = Path(__file__).resolve().parents[2]
labels = json.loads((root / "assets/model/labels.json").read_text())
index = json.loads((root / "app/public/model/body.parts.json").read_text())
count = 0
for name, node in index["nodes"].items():
    for raw in node.get("from", [name]):
        pid, side = parse_name(raw)
        part = grouping_id(node["layer"], pid, labels)
        assert (part, side) == (node["part_id"], node["side"]), (raw, name, part, node["part_id"])
        assert bool(ENVELOPE.search(part)) == node.get("envelope", False), name
        count += 1
print(f"{count} names checked across {len(index['nodes'])} nodes")
