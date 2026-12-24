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
