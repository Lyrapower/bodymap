# Spanish terminology review after the hip and tibia split

[Issue 2](https://github.com/Lyrapower/bodymap/issues/2) · 26 December 2026

Compare [PR 8 at 5ef8627](https://github.com/Lyrapower/bodymap/blob/5ef8627ce237007882965913f28c4f1a9ec4d6ee/docs/spanish-label-audit.md)
with [labels at 2a16103](https://github.com/Lyrapower/bodymap/blob/2a161030b561cfd9d988c67c5785a3cfbf99b9e1/assets/model/labels.json)
and the [shipped node map](https://github.com/Lyrapower/bodymap/blob/2a161030b561cfd9d988c67c5785a3cfbf99b9e1/app/public/model/body.parts.json).
All 43 prior Spanish strings survive unchanged. The inventory grew from 473 to
475 IDs and from 43 to 45 Spanish entries. The existing hip_bone gained Spanish.
The two new IDs are tibia_bone and the bursa. Counts include historical keys.

## Corrections to the interpretation of PR 8

Each row applies to both .l (left) and .r (right). Sources establish terminology.
The packaged sidecar independently establishes the software mapping.

| Source node | Current ID and layer | Finding |
| --- | --- | --- |
| Hip bone | `hip_bone` · bone | Keep **Hueso coxal**. The [Clínica Universidad de Navarra dictionary, coxal](https://www.cun.es/diccionario-medico/terminos/coxal) identifies a paired bone. *Hueso innominado* and *hueso ilíaco* are attested alternatives. *Ilion* alone denotes only a component. [Cadera](https://www.cun.es/diccionario-medico/terminos/cadera) can denote the region or joint. Keep it for historical `hip`, never as the specific bone name. |
| Tibia | `tibia_bone` · bone | Keep **Tibia**. [CUN, tibia](https://www.cun.es/diccionario-medico/terminos/tibia) identifies the long bone between knee and ankle. The spelling agrees with historical `tibia`. That agreement cannot disambiguate old hits. |
| Subcutaneous bursa of tuberosity of tibia | `subcutaneous_bursa_of_tuberosity_of_tibia` · muscle layer, envelope | [IFAA TA98 A04.8.05.020](https://ifaa.unifr.ch/Public/EntryPage/TA98%20Tree/Entity%20TA98%20EN/04.8.05.020%20Entity%20TA98%20EN.htm) pairs *Bursa subcutanea tuberositatis tibiae* with this English name. The display layer does not classify it as muscle. Spanish **UNVERIFIED**. Preserve English fallback. |

The old mixed grouping is absent from the six current nodes. Neither legacy ID
owns a current node. Under the [recovery rules](../assets/model/CHANGES.md),
old hip points retain their frame. Only bone-depth tibia records resolve
unambiguously. Other depths remain unresolved, including endpoints.
An envelope tap may anchor on a nearby solid. No retrospective relabeling,
clinical validation or Spanish bursa translation is implied.

## Reproduction

Fetch PR 8 and use its pinned revision above as BASE. Run from the repository root.

```sh
git fetch origin refs/pull/8/head
BASE=5ef8627ce237007882965913f28c4f1a9ec4d6ee
git diff "$BASE" 2a16103 -- assets/model/labels.json
python3 -B assets/model/test_grouping.py
node core/tests/run.mjs
cd app
npm ci
npm test
npm run build
tmp=$(mktemp)
cp public/model/body.parts.json "$tmp"
node scripts/merge-labels.mjs "$tmp"
cmp public/model/body.parts.json "$tmp"
rm "$tmp"
```

The grouping replay checked 961 names across 796 nodes. Core checks and
89 app tests passed. The build succeeded and the sidecar merge was byte-stable.
