# RELAE — tap where it hurts on a 3D body, keep a record a doctor can read

[![CI](https://github.com/Lyrapower/bodymap/actions/workflows/ci.yml/badge.svg)](https://github.com/Lyrapower/bodymap/actions/workflows/ci.yml) [![DCO](https://github.com/Lyrapower/bodymap/actions/workflows/dco.yml/badge.svg)](https://github.com/Lyrapower/bodymap/actions/workflows/dco.yml)

**[▶ Try RELAE now (no installation)](https://lyrapower.github.io/bodymap/)** · English / 中文 · local-first · no account or analytics.

<p align="center"><img src="docs/demo.gif" width="300" alt="Turning the 3D body, tapping the left shoulder to mark it, then switching to the muscle layer" /></p>

**Try it with a fictional symptom:**
1. Tap a spot on the 3D body, then switch between skin, muscle and bone.
2. Add what it feels like and its intensity, or leave details for later.
3. Open Timeline or History; in More, choose a clinician export or backup. Delete your fictional record in History afterwards.

**[Open the app](https://lyrapower.github.io/bodymap/)** · [Run it locally](#run) · [Explore the data format](#data-format)

If the tool is useful to you, star this repository to find it again and help others discover it. Feedback, bug reports and contributions are welcome. The app also links back here from its footer and More → About.

**Anything that hurts can be written down. Nothing is wrong, nothing is judged.**
**怎样的不舒服都能记下来。没有问题，没有评判。**

## Why

Pain is hard to put into words, and harder to remember accurately a week later in a doctor's office. RELAE lets you tap the spot on a 3D body, say what it feels like and how long it lasted. Over weeks the records become something a clinician can read in one page, and something you can look back on yourself.

*A record, not a diagnosis.* 这是记录，不是诊断。 RELAE does not diagnose and is not a medical device.

**Who it is for:** people who find pain hard to put into words. Children and older people. People living with something long-term. People who see doctors rarely and don't know which door. Anyone who has been told "we can't find anything" and knows it is still real.

## What it does

- **Mark on a 3D body**, by part and depth (skin, muscle, bone, deep). Point, patch, line or radiating. 418 named parts, left and right.
- **Record what it feels like** with plain words (McGill vocabulary) and a 0–10 intensity. Start time; end time when it passes.
- **One tap when it happens.** Details can wait.
- **Body & mind on one timeline.** Stress, mood, sleep, optional on every record.
- **Two exports.** For your clinician: since your last visit, in the order clinicians are trained to read (SOCRATES), with an "already checked" column. For you: the whole line, gaps and all.
- **Who to see.** When you ask, a transparent lookup lists where people with records like yours usually start. Two or three doors, never one; emergency last.
- **Opens offline.** After the first visit the app and the body model are cached on the phone, so it opens with no network (checked in Chromium and in Safari on an iPhone).
- **Yours.** Everything stays on your device. Export a backup file whenever you like. No account, no server, no analytics.
- 中文 / English.

<p align="center">
  <img src="docs/01_body.png" width="30%" alt="A mark on the body with the record panel" />
  <img src="docs/02_timeline.png" width="30%" alt="Timeline: dots, mind rows, gaps" />
  <img src="docs/03_doctor_export.png" width="30%" alt="Export for a clinician" />
</p>

## How it works

```mermaid
flowchart LR
  tap[Tap on the body] --> ray[Raycast into the 3D model<br/>skin · muscle · bone layers]
  ray --> loc["Body location<br/>part · side · position inside the part · depth · view"]
  loc --> rec[(Record, plain JSON<br/>append-only, in IndexedDB)]
  rec --> tl[Timeline]
  rec --> ex[Clinician export<br/>SOCRATES order]
  rec --> bk[Backup file]
```

A location is stored relative to the body part (its left/right side and a position inside the part's box), not as screen or world coordinates, so a mark lands on the same spot when you turn the body, change layers or open the record later. A tap on the skin is named by the part underneath it; a tap on a thin wrapping (fascia, bursa, tendon sheath) is named by the muscle or bone right behind it.

## The body model

The 3D body is derived from [Z-Anatomy](https://github.com/Z-Anatomy) (itself from BodyParts3D), CC BY-SA 4.0. `assets/model/export_zanatomy.py` exports it with Blender into one 12.4 MiB `body.glb`: 573 muscle parts (with their fascia and tendon sheaths), 222 bone parts and a skin shell, about 506k triangles. [`assets/model/CHANGES.md`](assets/model/CHANGES.md) records every change made to the model.

The production build ships a 7.04 MiB meshopt GLB with an offline decoder.
The viewer draws one mesh per visible layer. A triangle range maps each hit
back to its original node. The swatches on the left change only the skin
finish. Choose Reduce motion to stop the light sweep.

![Portrait previews of Tide, Contour and Porcelain](docs/surfaces.webp)

## Run

```
git clone https://github.com/Lyrapower/bodymap
cd bodymap/app
npm ci
npm run dev            # open on a phone: npm run dev -- --host
```

Open it in Safari on a phone and add it to the home screen. The records stay in the browser on that device and never leave it.

## Tests

```
node core/tests/run.mjs                      # data rules, exports, routing, no words of judgement in the strings
cd app && npm run build && npm test          # types, unit tests
npm run e2e && npm run e2e:d1                # real browser on a phone viewport: taps, forms, storage, exports, 1000-record and bad-import cases
node e2e/model-integrity.mjs                 # compare all deployed triangle corners to the source GLB
node e2e/portrait.mjs                        # draw counts and previews, set CHROMIUM_PATH if needed
E2E_ENGINE=webkit npm run e2e:d1             # portable WebKit via Playwright, pointer drag
npm run e2e:offline                          # first visit online, then the network is cut: the body and saved records still load
npm run e2e:webkit                           # the same in WebKit (Safari's engine), with touch input; needs WebKitGTK + WebKitWebDriver
```

## Data format

Records are plain JSON. See [`core/schema/README.md`](core/schema/README.md). The format is versioned and append-only: an edit writes a new record that `supersedes` the old one, and a backup file carries every version. Deleting a record (the only non-append action) asks first and removes all of its versions.

## Roadmap

- Measure first draw, sustained frame rate and peak memory on older phones
- An organ layer, so "deep" marks have something to land on
- More languages for the body part names and the exports

## Contributing

Issues and pull requests are welcome; issues labelled [`good first issue`](https://github.com/Lyrapower/bodymap/labels/good%20first%20issue) are small and self-contained. Please read [CONTRIBUTING.md](CONTRIBUTING.md) first: every commit is signed off (DCO), and two rules are not negotiable (it records, it never judges; records are points, never interpolated).

## License

Code: [AGPL-3.0](LICENSE). Body model: CC BY-SA 4.0, see [ATTRIBUTION.md](ATTRIBUTION.md). Contributions: see [CONTRIBUTING.md](CONTRIBUTING.md) (DCO).

Built with Claude (Anthropic).

## More by Lyrapower

Playable in the browser: [蟒行记 MangXingJi](https://lyrapower.github.io/Lyrapower/mangxingji/) (learn Python in five-minute sessions) · [地球Online · 玩家指南](https://lyrapower.github.io/Lyrapower/earth-online-guide/) (seven Chinese classics, bilingual, narrated) · [Night Shift · 港城夜班](https://lyrapower.github.io/Lyrapower/night-shift/) · [all works](https://lyrapower.github.io/Lyrapower/)

### Single-file desktop preview

From app/ after npm ci, run `npm run build && node scripts/portable.mjs`.
Open RELAE.html in a WebGL 2 desktop browser. No server or network is needed.
The file includes its own model and labels. It does not contain saved records.
File URL storage varies across browsers and may change when moving a file.
Use sample entries for preview and back up any records before changing builds.
The hosted PWA remains the supported route on a phone.

Run `node e2e/orbit.mjs` after building to measure 240 frames on a 390×844
viewport and check that detail returns after motion. `node e2e/portable.mjs`
exercises the file directly with networking disabled. Both require Playwright
Chromium or CHROMIUM_PATH pointing at a compatible Chromium executable.
