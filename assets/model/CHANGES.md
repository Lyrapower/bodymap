# Model changes

Source: Z-Anatomy (CC BY-SA 4.0), derived from BodyParts3D. Attribution lives in ../../ATTRIBUTION.md and in the app's About section.
File used: `Z-Anatomy/Startup.blend` from `Z-Anatomy.zip` in https://github.com/Z-Anatomy/Models-of-human-anatomy
(repository head 7b8d2e3, 2026-10-14; the .blend inside is dated 2023-05-02). The derived files `app/public/model/body.glb` and
`app/public/model/body.parts.json` are CC BY-SA 4.0 as well.

Export done 2026-10-14 with `assets/model/export_zanatomy.py` (command in its docstring). The placeholder model stays in
`app/public/model/placeholder.*`; `app/src/config.ts` switches between them.

- Blender version: 4.0.2 (Ubuntu 24.04 package), headless, `--factory-startup`; the .blend is read as a library, peak RAM ~1.7 GB, ~50 s.
- Layers kept: skin, muscles, skeleton. Organs, vessels, nerves, joints and ligaments omitted at v1.
  - Muscle: collection `4: Muscular system` (683 meshes kept; includes fascia, bursae, tendon sheaths).
  - Bone: collection `1: Skeletal system` (277 meshes kept; includes cartilages and teeth).
  - Skipped: label / group helpers whose names end in `.j` `.g` `.i` `.t` (no faces or not rendered); HOOK and BOOLEAN modifiers
    (they drive the label lines). Subsurf capped at level 1, then all modifiers applied.
  - Skin: Z-Anatomy has no skin surface (Integument > Skin holds only empty collections, hair and nails). The skin layer is built
    from the decimated muscles + bones: voxel remesh 6 mm, Laplacian smooth x6, pushed out 4 mm along normals, decimated to 60 000
    triangles. One node `Skin`, part_id `skin`, `generic: true`.
- Parts of one structure are joined into one node named by `labels.json` ("Clavicular head / Sternocostal head / Abdominal part of
  pectoralis major muscle.l" -> `Pectoralis major.l`, "Manubrium / Body of sternum" -> `Sternum`), so one part_id + side = one node.
  The original Z-Anatomy names are kept in `body.parts.json` under `from`. 960 source meshes -> 795 nodes + skin = 796.
- Thin wrappings (fascia, bursa, tendon sheath, retinaculum) carry `envelope: true`; a tap on one is named by the muscle or bone up to
  2 cm behind it (app/src/viewer/viewer.ts), otherwise by the wrapping itself.
- Decimation ratio per layer: muscle 0.12, bone 0.25, skin to 60 000 triangles.
- Triangles: muscle 272 377 (573 nodes), bone 173 829 (222 nodes), skin 60 000 (1 node); total 506 206.
- File size: body.glb 12 963 400 bytes (12.4 MiB); body.parts.json 143 793 bytes.
- Mesh naming: node names are the Z-Anatomy names (or the joined name above); part_id = snake case, side stripped, a trailing
  "muscle" / "bone" dropped. Mapping file: `body.parts.json` (written by the script). zh labels: all 418 part_ids from an exact
  labels.json entry (since D4); a part with no entry would show its English Z-Anatomy name in both languages.
- Export: glTF 2.0 binary (.glb), no Draco (the app has no decoder), no materials, no UVs. Meshes are baked in world space (no node
  transforms), so `local` is relative to an axis-aligned box.
- Units / origin: metres, feet at y = 0 (min y 0.002), height 1.711 m, facing +Z, patient's left = +X. Z-Anatomy is Z-up, facing -Y,
  left at +X; the glTF Y-up conversion alone gives the app's convention, so nothing is rotated. Checked by app/test/model.test.ts.

## Browser rendering revision

The checked-in Z-Anatomy GLB remains the source. During production builds,
`app/scripts/surface.mjs` welds only byte-identical positions on the synthetic
skin (179,668 exported vertices to 30,018), recomputes normals and smooths
the normal field with repeated one-ring diffusion (2 passes everywhere,
up to 5 across the trunk, up to 14 on the head, blended at the neck). No vertex displacement, triangle removal,
reorientation, new anatomical structures or coordinate migration.
`pack-model.mjs` applies EXT_meshopt_compression after that change, checks
each decoded view against its input and replaces only the dist GLB. The
derived GLB and renders retain CC BY-SA 4.0 attribution (see ATTRIBUTION.md).
The runtime batches the original muscle and bone surfaces separately.
Part IDs, sides and frames still come from the source nodes.

Spanish labels are a partial, original translation of the English names in
labels.json. This does not change the UI locale switch.

The viewer subdivides selected skin edges in memory over the hands, knees,
upper chest, neck and head. Shared curved splits are constrained near thin
triangles. Rendering and picking use the same refined skin. Original bounds
remain the storage frame. Muscle and bone batch normals use signed normalized
16-bit components. No source GLB or labels were replaced.

The current viewer also computes a signed curvature shading attribute on
connected edges. Wide moving views use the packed source triangles with
shared refined attributes. Marks, exports and still frames stay full detail.

## Hip and tibial coordinate frames · follow-up to #8

The source mesh names and boxes are unchanged. The GLB SHA-256 remains
`ba32335774dedc048371862571b706d79b237ba6a0f8a6f29620f3901bc0e983`.
The previous export stripped “bone” from “Hip bone” and merged a bursa by
its “of tibia” suffix. A layer-specific uniqueness test missed the latter
because the viewer looked up only ID and side. Exact curated names now
take precedence over suffix grouping after the two bone overrides.

| Both sides | Current ID | Historical handling |
| --- | --- | --- |
| Hip bone | `hip_bone` | Old `hip` resolves to the same frame. Its regional label remains available. |
| Tibia | `tibia_bone` | Old `tibia` with bone depth resolves to the bone, including on a skin snapshot. |
| Subcutaneous bursa of tuberosity of tibia | `subcutaneous_bursa_of_tuberosity_of_tibia` | Muscle layer, envelope. A nearby solid within 20 mm can be the saved anchor. |

Old `tibia` coordinates with other depths do not uniquely identify a box.
Depth records the tapped surface. Both the bone and bursa could be selected
through another surface. The app leaves the stored record and historical text
intact and omits the ambiguous point or line endpoint from 3D and print.
The old text alone cannot confirm a bone hit. Older clients do not know the
new IDs. Hand and foot still have separate cross-layer collisions outside
this change.

Terminology references include [FIPAT TA2, Part 2](https://fipat.library.dal.ca/wp-content/uploads/2020/09/FIPAT-TA2-Part-2.pdf#page=79)
for the bursa and [Kenhub, extremidad inferior](https://www.kenhub.com/es/library/anatomia-es/anatomia-de-la-extremidad-inferior)
for *hueso coxal*. The Spanish bursa name is unverified and falls back to English.

### Reproduction

Run from the repository root with Node 22+, Python 3 and Playwright Chromium.

```sh
python3 -B assets/model/test_grouping.py
node core/tests/run.mjs
cd app
npm ci
npm test
npm run build
npx playwright-core install chromium
export CHROMIUM_PATH="$(node -p 'require("playwright-core").chromium.executablePath()')"
node e2e/anchors.mjs
node e2e/part-recovery.mjs
```

The grouping replay checked 961 names from 796 nodes. Chromium inspected
both sides in the packed model, cast rays and redrew the resulting locations.
The two bursa rays selected rectus femoris behind the envelope in this view.
The recovery test compared all nodes after missing, altered, wrong-version
and restored metadata, with zero mismatches and unchanged stored records.
Full Blender re-export, clinical validation and recovery of ambiguous legacy
coordinates are **NOT YET ACCEPTED**.
