# RELAE layer readback · issue 3

Single-layer front view, 390 × 844 CSS pixels, DPR 1, antialiasing on, reduced motion, fresh browser context per run, service workers blocked, no records or markers. Chromium on Linux with SwiftShader. This measures geometry submissions at rest. **Older-phone performance, median and p95 frame times — NOT YET ACCEPTED.** No physical phone or timed interaction was available.

| Visible layer | Before meshes | After meshes | Before whole-scene calls | After whole-scene calls |
| --- | ---: | ---: | ---: | ---: |
| Skin | 1 | 1 | 1 | 1 |
| Muscle | 573 | 1 | 573 | 1 |
| Bone | 222 | 1 | 222 | 1 |

The first two runs serve the same unpacked model and metadata from the newer checkout over both production builds. The third uses the newer build's shipped packed assets and gives the same counts as the second. No production file is modified. The revisions include other changes such as skin refinement. These results describe structural changes only and cannot be converted into speedups.

The original viewer predates drawCalls(), so its counter reads renderer.info.render.calls directly. The newer viewer uses the loopback hook. For each layer, enable it before disabling the others, set a fixed camera before each explicit render, discard two renders and require five identical positive scene counts. Check the visible model subtree separately against layer membership. The raw [receipt](layers.json) includes camera position, quaternion, vertical FOV, model digests, builds, renderer and samples. Missing models, empty layers and unstable counts invalidate the run.

## Reproduce

From the repository root with full git history, Node 24, Python 3 and Playwright installed, use two clean detached worktrees. Set CHROMIUM_PATH to a Chromium executable with SwiftShader or install Chromium with Playwright. The script reads local production builds only.

```sh
set -eu
work=$(mktemp -d)
git worktree add --detach "$work/before" 35eb76fb3586ea466ded965652e5ce5f10122d7c
git worktree add --detach "$work/after" 4d0ceb75cbbca1f0ecfa414625a4a9151978731b
for rev in before after
do
  (cd "$work/$rev/app" && npm ci && npm run build)
done
python3 docs/benchmarks/layers.py "$work/before/app" "$work/after/app" > "$work/run.json"
cat "$work/run.json"
git worktree remove "$work/before"
git worktree remove "$work/after"
```

For a future device trial use the same device, browser, DPR and camera for both revisions. Alternate order, warm up, replay the same fixed-duration orbit and report raw frame intervals, sample counts, median and p95 by layer. Record thermal and power conditions separately.

## Phone trial kit

Build clean detached checkouts as above. For the newer revision use
`f646f6c9e72f078d9a0c53ec4d9e643655a5d97b` to reproduce the kit test.
Before removing the worktrees, run from the repository root:

```sh
python3 docs/benchmarks/smoke_phone.py "$work/before/app" "$work/after/app"
python3 docs/benchmarks/phone.py "$work/before/app" --port 8173
# In another terminal with the same work path
python3 docs/benchmarks/phone.py "$work/after/app" --port 8174
```

For Android USB debugging on a trusted development device, forward each port
using `adb reverse tcp:8173 tcp:8173` and `adb reverse tcp:8174 tcp:8174`.
Open each printed 127.0.0.1 URL on the phone in a fresh private session.
Never expose the loopback test hooks on a LAN. Close each session between
runs. Remove the mappings afterwards with `adb reverse --remove tcp:8173`
and `adb reverse --remove tcp:8174`.

Keep orientation, browser, DPR, power settings and temperature stable.
Record phone model, OS, browser, refresh rate, battery and thermal state
alongside each JSON. Use before/after/after/before order. Wait for each
orbit and tap the rotation button ten times as prompted, then save the JSON.
Stay in the foreground. Compare only matched fixture hashes, viewport,
drawing buffer, antialiasing and model version. Check script hashes against
the clean builds. No data is uploaded.

Each layer gets 20 warmup turns then an eight-second orbit. The kit records
intervals between returns from viewer render calls, submitted frames per
second and pointer event timestamp to next rotation render return. Raw
milliseconds, sample counts, median and nearest-rank p95 are included.
This measures CPU-side submission. It cannot establish GPU presentation,
touch-to-photon latency or picking speed. The button calls faceAzimuth.
These revisions differ beyond batching.

The Playwright test exercises both downloads with emulated touch and
checks that untrusted DOM events do not advance the trial. Browser automation
can produce trusted events, so a receipt alone cannot authenticate hardware.
Physical phone and iOS measurements remain **NOT YET ACCEPTED**.
