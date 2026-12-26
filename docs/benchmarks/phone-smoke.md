# Phone harness validation

Run from the repository root after building both app directories as described in README.md.

```sh
CHROMIUM_PATH=/tmp/chromium python -Bu docs/benchmarks/smoke_phone.py ../old/app app
```

Linux, Chromium with SwiftShader, 390 × 844 CSS px, emulated touch, service workers blocked.
The smoke test used the pinned raw GLB and sidecar. The two output lines were:

```text
35eb76fb3586ea466ded965652e5ce5f10122d7c automated only, 10 taps per layer
f646f6c9e72f078d9a0c53ec4d9e643655a5d97b automated only, 10 taps per layer
```

Both downloads parsed. Each of six layer trials collected at least 30 frame
intervals and ten touch samples. The DOM-dispatched control before each tap
did not advance the counter. Body meshes in skin, muscle, bone order matched
1/573/222 and 1/1/1. This is a workflow test. Physical device timings remain
**NOT YET ACCEPTED**.

## Provenance

The signed contribution c106554c74c0ecc752e987b55b255f45b46edc2e and merge
0a732d99310e5643efed14590b4bb6ba2505980c have the identical Git tree
3fbe8784d8e18a174eb4f79cebbc7751578da7db. The merge message omitted its
trailer. The commit adding this receipt supplies a supplemental sign-off for
that same contribution. The historical [DCO run](https://github.com/Lyrapower/bodymap/actions/runs/52006899679)
remains failed. No history or check has been rewritten.
