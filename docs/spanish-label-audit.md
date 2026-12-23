# Spanish anatomical labels · Issue [#2](https://github.com/Lyrapower/bodymap/issues/2)

Audited 2026-12-23 against [curated labels](https://github.com/Lyrapower/bodymap/blob/c865eafa8dccde874bd80a0593f36b41bdbb4571/assets/model/labels.json) and the [production part index](https://github.com/Lyrapower/bodymap/blob/c865eafa8dccde874bd80a0593f36b41bdbb4571/app/public/model/body.parts.json) for `z-anatomy-2024-v1`.

**43 of 473 IDs carry Spanish.** All 43 terms have supporting usage for the English concept. Of these, 41 have consistent node scope, one has mixed referents and one needs a scope decision. Keep all spellings. No Spanish-only change resolves either exception.

## Reading the evidence

The first link in each row points to the Spanish Kenhub anatomy atlas. Find the linked Latin term in the image caption or terminology panel, or the indicated Spanish section for the hip. CUN links give additional Spanish usage in the Clínica Universidad de Navarra medical dictionary, sometimes under a related headword. The atlas supplies the cross-language identification. These are usage attestations, without a claim of exclusive official preference or original translator provenance.

Compare the ID and English gloss with the original GLB node names via `body.parts.json`. Left and right share one term. For muscles, the short form omits *músculo* and retains its qualifiers. “Also” identifies an attested alternative for the same referent. Other rows need no synonym substitution. The last column describes the match or limits it. Regional group names cover aggregated structures. This review does not validate mesh shape or clinical use.

| Stable part ID | Spanish as shipped | English | Source and locator | ID match and alternatives |
|---|---|---|---|---|
| `frontalis` | Frontal | Frontalis | [Musculus frontalis](https://www.kenhub.com/es/library/anatomia-es/musculo-frontal) | Frontal belly of occipitofrontalis. Short muscle name, distinct from frontal bone. |
| `temporalis` | Temporal | Temporalis | [Musculus temporalis](https://www.kenhub.com/es/library/anatomia-es/musculo-temporal-es) · [CUN](https://www.cun.es/diccionario-medico/terminos/musculo-temporal) | Muscle in the temporal fossa. The layer distinguishes it from temporal bone. |
| `masseter` | Masetero | Masseter | [Musculus masseter](https://www.kenhub.com/es/library/anatomia-es/musculo-masetero) · [CUN](https://www.cun.es/diccionario-medico/terminos/masetero) | Jaw elevator, distinct from temporalis. |
| `orbicularis_oculi` | Orbicular del ojo | Orbicularis oculi | [Musculus orbicularis oculi](https://www.kenhub.com/es/library/anatomia-es/musculo-orbicular-del-ojo) · [CUN](https://www.cun.es/diccionario-medico/terminos/orbicular) | Eye ring. Also orbicular de los párpados. |
| `orbicularis_oris` | Orbicular de la boca | Orbicularis oris | [Musculus orbicularis oris](https://www.kenhub.com/es/library/anatomia-es/musculo-orbicular-de-la-boca) | Mouth ring. Also [orbicular de los labios](https://www.cun.es/diccionario-medico/terminos/orbicular). |
| `sternocleidomastoid` | Esternocleidomastoideo | Sternocleidomastoid | [Musculus sternocleidomastoideus](https://www.kenhub.com/es/library/anatomia-es/musculo-esternocleidomastoideo-es) · [CUN](https://www.cun.es/diccionario-medico/terminos/nervio-cervical-transverso) | Neck muscle spanning sternum, clavicle and mastoid. |
| `trapezius` | Trapecio | Trapezius | [Musculus trapezius](https://www.kenhub.com/es/library/anatomia-es/musculo-trapecio) · [CUN](https://www.cun.es/diccionario-medico/terminos/musculo-trapecio) | Back muscle. The carpal bone would be a different sense of trapecio. |
| `deltoid` | Deltoides | Deltoid | [Musculus deltoideus](https://www.kenhub.com/es/library/anatomia-es/musculo-deltoides) | Shoulder muscle, distinct from the deltoid ligament. |
| `pectoralis_major` | Pectoral mayor | Pectoralis major | [Musculus pectoralis major](https://www.kenhub.com/es/library/anatomia-es/musculo-pectoral-mayor) · [CUN](https://www.cun.es/diccionario-medico/terminos/musculo-pectoral) | Larger superficial pectoral. |
| `pectoralis_minor` | Pectoral menor | Pectoralis minor | [Musculus pectoralis minor](https://www.kenhub.com/es/library/anatomia-es/musculo-pectoral-menor) · [CUN](https://www.cun.es/diccionario-medico/terminos/musculo-pectoral) | Smaller deep pectoral. |
| `serratus_anterior` | Serrato anterior | Serratus anterior | [Musculus serratus anterior](https://www.kenhub.com/es/library/anatomia-es/musculos-del-tronco) · [CUN](https://www.cun.es/diccionario-medico/terminos/serrato-anterior) | Anterior thoracic serratus. |
| `latissimus_dorsi` | Dorsal ancho | Latissimus dorsi | [Musculus latissimus dorsi](https://www.kenhub.com/es/library/anatomia-es/musculo-dorsal-ancho) · [CUN](https://www.cun.es/diccionario-medico/terminos/dorsal) | Also gran dorsal or latísimo del dorso. |
| `rhomboid_major` | Romboides mayor | Rhomboid major | [Musculus rhomboideus major](https://www.kenhub.com/es/library/anatomia-es/musculos-romboides-es) · [CUN](https://www.cun.es/diccionario-medico/terminos/musculo-romboide) | Larger rhomboid. |
| `rhomboid_minor` | Romboides menor | Rhomboid minor | [Musculus rhomboideus minor](https://www.kenhub.com/es/library/anatomia-es/musculos-romboides-es) · [CUN](https://www.cun.es/diccionario-medico/terminos/musculo-romboide) | Smaller rhomboid. |
| `supraspinatus` | Supraespinoso | Supraspinatus | [Musculus supraspinatus](https://www.kenhub.com/es/library/anatomia-es/musculo-supraespinoso) | Above the scapular spine. |
| `infraspinatus` | Infraespinoso | Infraspinatus | [Musculus infraspinatus](https://www.kenhub.com/es/library/anatomia-es/musculo-infraespinoso) · [CUN](https://www.cun.es/diccionario-medico/terminos/infraespinoso) | Below the scapular spine. |
| `biceps_brachii` | Bíceps braquial | Biceps brachii | [Musculus biceps brachii](https://www.kenhub.com/es/library/anatomia-es/musculo-biceps-braquial) · [CUN](https://www.cun.es/diccionario-medico/terminos/biceps) | Arm biceps, distinct from biceps femoris. |
| `triceps_brachii` | Tríceps braquial | Triceps brachii | [Musculus triceps brachii](https://www.kenhub.com/es/library/anatomia-es/musculos-del-brazo) · [CUN](https://www.cun.es/diccionario-medico/terminos/musculo-triceps-braquial) | Arm triceps, distinct from triceps surae. |
| `rectus_abdominis` | Recto del abdomen | Rectus abdominis | [Musculus rectus abdominis](https://www.kenhub.com/es/library/anatomia-es/musculo-recto-del-abdomen) | Anterior abdominal wall. |
| `gluteus_maximus` | Glúteo mayor | Gluteus maximus | [Musculus gluteus maximus](https://www.kenhub.com/es/library/anatomia-es/musculo-gluteo-mayor) · [CUN](https://www.cun.es/diccionario-medico/terminos/gluteo) | Also glúteo máximo. |
| `gluteus_medius` | Glúteo medio | Gluteus medius | [Musculus gluteus medius](https://www.kenhub.com/es/library/anatomia-es/musculo-gluteo-medio) · [CUN](https://www.cun.es/diccionario-medico/terminos/gluteo) | Middle gluteal muscle, distinct from minimus. |
| `rectus_femoris` | Recto femoral | Rectus femoris | [Musculus rectus femoris](https://www.kenhub.com/es/library/anatomia-es/musculo-cuadriceps-femoral) · [CUN](https://www.cun.es/diccionario-medico/terminos/musculo-recto-anterior-muslo) | Quadriceps component. Also recto anterior del muslo. |
| `soleus` | Sóleo | Soleus | [Musculus soleus](https://www.kenhub.com/es/library/anatomia-es/musculo-soleo-es) · [CUN](https://www.cun.es/diccionario-medico/terminos/triceps-sural) | Calf component, not the entire triceps surae. |
| `tibialis_anterior` | Tibial anterior | Tibialis anterior | [Musculus tibialis anterior](https://www.kenhub.com/es/library/anatomia-es/musculo-tibial-anterior-es) · [CUN](https://www.cun.es/diccionario-medico/terminos/musculo-tibial-anterior) | Anterior leg muscle, distinct from the bone. |
| `mandible` | Mandíbula | Mandible | [Mandibula](https://www.kenhub.com/es/library/anatomia-es/mandibula) · [CUN](https://www.cun.es/diccionario-medico/terminos/musculo-temporal) | Lower jaw. |
| `sacrum` | Sacro | Sacrum | [Os sacrum](https://www.kenhub.com/es/library/anatomia-es/sacro-es) | Sacral bone. |
| `clavicle` | Clavícula | Clavicle | [Clavicula](https://www.kenhub.com/es/library/anatomia-es/clavicula-anatomia) · [CUN](https://www.cun.es/diccionario-medico/terminos/musculo-subclavio) | Collarbone. |
| `scapula` | Escápula | Scapula | [Scapula](https://www.kenhub.com/es/library/anatomia-es/escapula-omoplato) · [CUN](https://www.cun.es/diccionario-medico/terminos/escapula) | Shoulder blade. Also omóplato. |
| `sternum` | Esternón | Sternum | [Sternum](https://www.kenhub.com/es/library/anatomia-es/esternon) · [CUN](https://www.cun.es/diccionario-medico/terminos/esternon) | Breastbone. |
| `humerus` | Húmero | Humerus | [Humerus](https://www.kenhub.com/es/library/anatomia-es/humero) · [CUN](https://www.cun.es/diccionario-medico/terminos/humero) | Upper arm bone. |
| `radius` | Radio | Radius | [Radius](https://www.kenhub.com/es/library/anatomia-es/radio-y-ulna-cubito) · [CUN](https://www.cun.es/diccionario-medico/terminos/radio) | Lateral forearm bone in anatomical position. |
| `ulna` | Cúbito | Ulna | [Ulna](https://www.kenhub.com/es/library/anatomia-es/radio-y-ulna-cubito) · [CUN](https://www.cun.es/diccionario-medico/terminos/cubito) | Medial forearm bone. Ulna and cúbito refer to the same bone. |
| `femur` | Fémur | Femur | [Os femoris](https://www.kenhub.com/es/library/anatomia-es/femur-anatomia) · [CUN](https://www.cun.es/diccionario-medico/terminos/femur) | Thigh bone. |
| `patella` | Rótula | Patella | [Patella](https://www.kenhub.com/es/library/anatomia-es/rotula-patela) · [CUN](https://www.cun.es/diccionario-medico/terminos/rotula) | Kneecap. Also patela. |
| `tibia` | Tibia | Tibia | [Tibia](https://www.kenhub.com/es/library/anatomia-es/tibia-es) · [CUN](https://www.cun.es/diccionario-medico/terminos/tibia) | **Mapping conflict.** Bone confirmed. Two bursa nodes share this ID. See below. |
| `fibula` | Peroné | Fibula | [Fibula](https://www.kenhub.com/es/library/anatomia-es/fibula-es) · [CUN](https://www.cun.es/diccionario-medico/terminos/perone) | Lateral leg bone. Also fíbula. |
| `calcaneus` | Calcáneo | Calcaneus | [Calcaneus](https://www.kenhub.com/es/library/anatomia-es/calcaneo) · [CUN](https://www.cun.es/diccionario-medico/terminos/calcaneo) | Heel bone. Also hueso calcáneo. |
| `skin` | Piel | Skin | [Cutis](https://www.kenhub.com/es/library/anatomia-es/histologia-de-la-piel) · [CUN](https://www.cun.es/diccionario-medico/terminos/sistema-tegumentario) | Generic surface, no site specificity. |
| `hand` | Mano | Hand | [Manus](https://www.kenhub.com/es/library/anatomia-es/mano-y-muneca) · [CUN](https://www.cun.es/diccionario-medico/terminos/tenar) | Regional group across muscle and bone layers. |
| `hip` | Cadera | Hip | [Cadera y pelvis](https://www.kenhub.com/es/library/anatomia-es/anatomia-de-la-extremidad-inferior) · [CUN](https://www.cun.es/diccionario-medico/terminos/cadera) | **Scope unresolved.** Hip region confirmed. Bone-specific equivalence unverified. |
| `foot` | Pie | Foot | [Pes](https://www.kenhub.com/es/library/anatomia-es/tobillo-y-pie-anatomia) · [CUN](https://www.cun.es/diccionario-medico/terminos/pie) | Regional group across muscle and bone layers. |
| `ankle` | Tobillo | Ankle | [Regio talocruralis](https://www.kenhub.com/es/library/anatomia-es/tobillo-y-pie-anatomia) · [CUN](https://www.cun.es/diccionario-medico/terminos/pie) | Regional group covering ankle retinacula. |
| `wrist` | Muñeca | Wrist | [Carpus](https://www.kenhub.com/es/library/anatomia-es/mano-y-muneca) · [CUN](https://www.cun.es/diccionario-medico/terminos/muneca) | Regional group covering wrist retinacula. |

## Exceptions and correction decision

- **`hip` — UNVERIFIED as a bone name.** The only two nodes are `Hip bone.l` and `Hip bone.r`. The [exporter](../assets/model/export_zanatomy.py) strips a trailing “bone” from an ID. [Cadera](https://www.cun.es/diccionario-medico/terminos/cadera) fits the curated English *Hip*. [Hueso coxal](https://www.cun.es/diccionario-medico/terminos/coxal) identifies the paired bone. They differ in scope. If the intended display contract is bone-specific, review all locales together before adopting *hueso coxal*. Keep the persisted ID stable.
- **`tibia` — MIXED.** `Tibia.l` and `Tibia.r` match the bone. Both `Subcutaneous bursa of tuberosity of tibia` nodes (.l and .r) also resolve to `tibia` on the muscle layer. A bursa is a separate structure. Its intended grouping and independent Spanish name are **UNVERIFIED**. Renaming the shared label would misname the bone. Review the grouping and saved-record implications separately.

## Runtime observations

The production loader resolved 88 nodes across the 43 IDs in the 796-part GLB. A missing metadata response yielded version `unknown`. Substituting `Radio` for `Cúbito` and redirecting `Ulna.r` to `radius` in a same-version metadata response changed neither the displayed term nor the resolved ID. [The loader](../app/src/body/model.ts) uses bundled labels and an embedded index. This test does not cover alteration of the bundle itself.

## Reproduction

From the repository root run `node core/tests/run.mjs`. In `app` run `npm ci`, `npm test` and `npm test -- test/naming.test.ts`. For a non-destructive synchronization check copy `public/model/body.parts.json` to a temporary path, run `node scripts/merge-labels.mjs <copy>` and compare with the original using `cmp`. These checks cover code and synchronization. Source interpretation remains a human review step.
