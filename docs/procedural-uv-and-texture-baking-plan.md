# Procedural NPC UVs, texture baking and runtime materials

**Implementation update · 28 December 2026 · Code review complete, visual acceptance pending**

The comparison baseline for this pass is [872116e](https://github.com/danielsobrado/drusniel-npcs/tree/872116e). It includes the newer mouth, eyelid, hair and age corrections. Keep that checkout for control A. The historical measurements below predate those corrections.

### What runs today

| Phase | Current behaviour | Remaining acceptance work |
| --- | --- | --- |
| P0 | The CPU audit fails on invalid bounds, cross-chart indices, overlaps, winding reversals and excess portrait p95 stretch. JSONL includes triangle IDs for local stretch above 8. | Review local maxima at the intended screen size. Runtime GPU baselines remain open. |
| P1 | Revision 3 uses separate scalp, collar, ear and opening charts, radial eye UVs and a guarded stretch solver. A crossing rolls back the pass and pins both segments. Narrow secondary folds can split along a ring or unfold across a shared edge. Source IDs drive expressions on both sides. | Look for discontinuities around the wet lip, ear rim, throat, teeth, inside the nostrils and at the nape under moving light. |
| P2 | Weighted shelves, aligned gutters, half-texel inset, smaller-mip retry and owner-bounded dilation. Missed triangle centroids trigger a 2×2 pass in affected atlas quadrants before padding. Resolve colour in linear light, renormalize normals and filter squared roughness. | The retry is bounded. Review logged residual misses at each export size. Check mirrored ridges and viewer-generated mipmaps. |
| P3 | Periodic skin, hair and cloth maps, mask-based cavity, directional hair response and live expression-driven folds. Near and middle use the same seeded tile origin. Neutral export excludes dynamic fold gain. | Inspect highlights, eye moisture, lips and changes across levels. Offline ray AO and hair cutouts remain conditional experiments. |
| P4 | One repeating pair per owner. The inline worker returns complete mip chains by transfer. Worker failure or timeout falls back to cooperative generation. Pending builds coalesce, cancel on last release and downsize to the upload budget. Speakers share materials per owner, mode, debug view and level. | Measure actual GPU upload and frame cost. The 256² pair uses 699,048 bytes including mips. The current single-set design needs no texture array or persistent store. YAML tier dimensions are targets for future unique bakes. |
| P5 | Portable GLB binds one linear ORM map for AO and metal/roughness. Tangents use packed UVs. Optional packing protects data channels. Palette reservations roll back on failure. Disposal is idempotent. | Verify independent reload, lossless parity and cancellation. KTX2 stays gated on parity. |
| P6 | Both town hosts accept the same revision 3 material modes. Existing ancestry, palette, culling and picture policies stay in place. Earlier revisions and creatures use procedural shading. | Record the two town routes below before changing defaults. |

### Review evidence and repeatable checks

From the repository root run these commands after installing dependencies.

```sh
npm run check:config
npx tsc --noEmit
npm run pack:check
node scripts/check-uv.mjs > probes.jsonl
node scripts/check-uv.mjs --all > presets.jsonl
npx vitest run tests/bakeChannels.test.ts tests/materialCache.test.ts tests/uvLayout.test.ts tests/appearance.test.ts tests/portrait.test.ts tests/export.test.ts tests/pack.test.ts tests/crowd.test.ts tests/hairCover.test.ts
```

The previous implementation at [90e7a64](https://github.com/danielsobrado/drusniel-npcs/tree/90e7a64) is the comparison for this review. The table shows the 95th percentile of directional stretch for the main near facial skin chart of `uv-audit-1`. Lower is better. The new layout separates the collar and scalp from this chart, and measures them independently against the secondary limit.

| Race | Previous | UV version 3 |
| --- | ---: | ---: |
| Orc | 3.66 | 2.10 |
| Goblin | 3.97 | 1.79 |
| Human | 3.89 | 1.88 |
| Dark elf | 4.00 | 1.81 |

All 189 revision 3 meshes from 63 presets passed the overlap, winding, ownership and stretch checks. Worst main-face p95 was 2.453 against 2.5. Worst secondary portrait p95 was 3.99914 against 4.0. The limits apply to chart percentiles. Individual triangles can still stretch more. Each mesh kept its previous triangle count. The comparison used matching preset IDs at each level.

The nine focused NPC suites passed 48 tests. Type checking, configuration consistency, the separate package consumer, one Simulator resident test and nine World Builder integration tests passed. Host tests used the local built package. Recheck clean installs with the published pins on the visual QA machines.

The geometry audit uses rest coordinates. It does not measure rendered pixel coverage, shader compilation, texture residency on a GPU or visual quality. The packed worker was exercised with a Node worker adapter. Check native browser startup, blocked-worker fallback and cancellation on the target machines.

### How to run the final comparison

1. Use `npm ci` and `npm run dev` in the NPC repository. Use the URL printed by Vite. Choose **Anatomical head**. Save the project, ID and camera, and reuse them across reloads. Run A from the baseline checkout. For B use `?materials=procedural`, C `?materials=reduced`, D `?materials=hybrid`. C simplifies only far meshes. D adds shared tiles to near and middle. B includes the updated AO path. A full reload clears the in-memory tile cache.
2. On a single person append `&materialLevel=near`, `middle` or `far` to lock geometry. For D near and middle append one of `&materialDebug=uv`, `normal`, `mask`, `roughness` or `ao`. These are lit diagnostic inputs. Remove debug options before judging final shading. The performance display reports requested mode, shared tile KiB, hits and live leases. Confirm tile bytes rise after generation and fall after the last user leaves. Record performance again without debug displays.
3. Compare neutral, closed eyes, anger, smiling and speech under moving grazing light. Zoom the nostrils, eyelid rims, inner ear, mouth corners, lower tusks, beard and nape. Capture front, profile and three-quarter views at fixed exposure. Reject crawling detail, hair piercing skin, broken silhouettes or seams that open in motion. Recheck the older age and hood cases from the checklist below.
4. Export 512, 1024, 2048 and 4096 pixel atlases. Include a speaking orc, goblin, glowing fixture and wolf. Record any mip downgrade warning. In an independent glTF viewer check the occlusion and metallic-roughness texture indices match, Y orientation, raised ridge direction, emission, neutral grey, jaw, blink, clip loops and silhouettes. Cancel a bake during readback and retry while the live character moves.
5. In Simulator change `lab/config/dressing.yaml` and regenerate configuration. In World Builder change `libraryPeople.materialMode` in `config/exploration.yaml`. Reload each town for each mode. Compare two residents who share a body and differ in palette. Cross 13 m and 45 m in both directions. Expect a far mesh in Simulator and eligible painted pictures in World Builder. Test exit and re-entry during a cold build. Follow the performance protocol below on target hardware.
6. Restore `procedural` in both hosts after QA. This disables tile and cheaper far variants. For the pre-change UV layout use the baseline package pin and lockfile together. Record failing recipe JSON, viewport, backend, GPU, build SHA, captures and timings alongside the gate that failed.

Baseline [NPC library 7ecc534](https://github.com/danielsobrado/drusniel-npcs/tree/7ecc534), [Population Simulator a734623](https://github.com/danielsobrado/drusniel-population-simulator/tree/a734623) and [World Builder ed5e999](https://github.com/danielsobrado/drusniel-world-builder/tree/ed5e999). Both hosts pin the same library. This plan expands [P1.4](npc-quality-roadmap.md#p14--improve-textures-and-lighting-in-the-lab-and-in-games) and [the skin and hair work](npc-skyrim-plan.md). The [revision 3 visual review](orc-goblin-art-direction.md#revision-3-review) is still open.

## Decision

Fix overlapping UVs first. Use the resulting stable coordinates to generate reusable skin, hair and cloth maps from code. Keep the resident's colours, wear and expressions adjustable while the game runs. Bake complete colour and material maps for portable GLB exports. For crowds, first test shared detail maps and a cheaper far shader. Only add unique runtime bakes where the measurements justify their cost.

Success means a wrinkle stays on the same brow while the character talks, the distant face keeps its identity and a busy market costs less to draw. UV unwrapping alone cannot promise a frame-rate gain. A bake trades shader work for generation, texture bandwidth, uploads and memory. It cannot repair intersecting tusks, an open neck seam, a missing silhouette or a bad rig.

**Scope** All six humanoid races use the same algorithms. Start with orcs and goblins as stress cases, with human and dark elf controls. Keep the current creature renderer and test the shared exporter against creatures. All sources must be procedural, deterministic and reproducible from recipe and versioned settings. No downloaded textures, hand-unwrapped heads or per-character exceptions.

## Evidence and current paths

| Area | What exists at the baseline | What must change |
| --- | --- | --- |
| Mesh | [MeshDraft](../src/library/body/MeshDraft.ts) gives grids coordinates in metres. [netCharts](../src/library/body/netCharts.ts) groups projected triangles by signed dominant axis. | Split the face into stable, non-overlapping islands. One projection can contain several surfaces at the same coordinate. |
| Runtime | [surface.ts](../src/library/three/surface.ts) samples generated noise, filters features by footprint and computes colour, height and roughness. [material.ts](../src/library/three/material.ts) shares this graph with [NpcCrowd](../src/library/three/NpcCrowd.ts). | Replace selected repeated work with shared samples. Compare against a simplified shader before attributing gains to baking. |
| Export | [atlas.ts](../src/library/three/atlas.ts) already weights charts. [bakeTextures.ts](../src/library/three/bakeTextures.ts) renders colour, roughness/metalness, slope normals and optional emission, then reads pixels back. | Keep export readback off the live path. Correct chart ownership, tangent basis and neutral material values before adding AO. |
| Padding | Three-pixel gutters and [four rounds of neighbour spread](../src/library/three/finishPicture.ts). | Enforce ownership and filter within each island. Gutter width alone cannot fix overlapping source triangles. |
| Crowds | [CrowdBatch](../src/library/three/CrowdBatch.ts) instances shared bodies. [CrowdPictures](../src/library/three/CrowdPictures.ts) can replace them with directional images after painting. | Preserve batching and individual palette rows. Measure actual representation counts. Picture rendering is a separate optimization. |

### Measured starting point

A CPU-only coverage probe of revision 3 near head skin found multiple triangles competing for the same samples **inside** a chart, before packing. Each fixture contained 8,972 skin triangles and six projection charts. The table counts a sample once if two or more triangle interiors cover it.

| Race | Covered samples at 2,048 samples/m | Multiply covered | Charts affected | Multiply covered at 1,024 samples/m |
| --- | ---: | ---: | ---: | ---: |
| Orc | 809,282 | 6,322 | 4 of 6 | 1,572 |
| Goblin | 462,858 | 1,758 | 5 of 6 | 527 |
| Human | 649,328 | 294 | 3 of 6 | 67 |
| Dark elf | 598,921 | 244 | 4 of 6 | 57 |

To reproduce, build the library and call `buildMesh(resolveBeing({ npcId: 'uv-audit-1', revision: 3, race }), 'near')` with `orc`, `goblin`, `human` and `darkElf`. Use the direct mesh before worker packaging. Select charts with `portrait?.piece === 0`. For each chart start a fresh coverage grid. Multiply the stored local UVs by the indicated density. Test every integer cell centre inside each triangle's bounding box. Increment coverage only if all three barycentric weights exceed `1e-6`. Sum cells with positive coverage and cells with coverage above one across charts.

These are samples per metre, independent of atlas size. The probe covers one identity per race. It neither measures final screen pixels nor proves that every overlap is visible. Thin triangles can escape sampling. Add exact triangle intersection checks before accepting a layout.

## Delivery order

Update the last column in the implementation commit for each step. Record the test command, measurements, evidence path and known exceptions. Include the tested SHA in the subsequent review. Use **implemented** and **visually accepted** separately.

| Step | Deliverable | Depends on | Status |
| --- | --- | --- | --- |
| P0 | Reproducible UV diagnostics and runtime baselines | Current main | CPU audit passed, GPU baseline pending |
| P1 | Stable face and body islands, preserved animation | P0 | Implemented, CPU gates passed |
| P2 | Atlas, padding, colour and normal correctness | P1 | Implemented, GPU parity pending |
| P3 | Procedural PBR sources and dynamic layers | P1–P2 | Implemented, visual review pending |
| P4 | Shared live textures, simplified far material and cache | P3 | Implemented, hardware budget pending |
| P5 | GLB parity, optional compression and lifecycle checks | P2–P4 | Implemented, viewer parity pending |
| P6 | Both town hosts, visual review and measured rollout | P4–P5 | Integrated, rollout gated |

### P0 · Establish controls before changing the mesh

1. Add `scripts/check-uv.mjs` and `npm run check:uv`. Emit JSON per recipe, level, chart role and island with triangle and vertex counts, UV area, physical area, minimum density, stretch p50/p95/max, orientation, overlaps, missing coverage and bytes. Write debug overlays only on request. Include source triangle IDs for every failure.
2. Use a uniform spatial grid over chart-local UV bounding boxes. Test each candidate pair once by clipping one triangle against the other in double precision. Normalize each island to a unit bounding square for robustness. Flag intersection area above `1e-12` in normalized units. Edge contact has zero area. Include adjacent triangles because a fold can put both on the same side of an edge. Reject non-finite UVs and zero area on visible nondegenerate triangles. Report geometric degeneracies separately.
3. For each triangle construct a local 2D orthonormal basis on the rest surface. Let `P` contain its two edge vectors in that basis in metres, `U` the corresponding UV edges in pixels and `J = U × inverse(P)`. The singular values of `J` give the two directional texel densities. Record `sqrt(abs(det(J)))` in pixels/m and `σmax / σmin` as stretch. Compare orientation to the island's expected winding. Exclude empty or degenerate geometry from inversion and fail with its ID.
4. Save the exact four probe recipes, one young and old adult of both presentations per race, a broken tusk, torn ear, hood, full beard and patched eye. Include the 63 `audit-<preset>` recipes from [fixtures](../tests/fixtures.ts) in the final CPU sweep. Use the four probes during development.
5. Freeze two performance controls. A uses the current production graph and layouts. B uses the new UV layout and the same procedural graph. Later compare C, the reduced far graph with no new textures, and D, C plus shared baked detail. Use identical motion, camera, pixel ratio, visible counts and shadow settings.

**Exit** The audit reproduces the overlap on the baseline, catches a synthetic folded pair, accepts touching edges and reports a collapsed triangle without crashing. The diagnostic runs without a browser.


### P1 · Replace the six-way head projection

Keep [faceNet.ts](../src/library/face/faceNet.ts) responsible for geometry. Add a small `face/uvLayout.ts` for topology labels and `body/uvIslands.ts` for seam splitting. Generate coordinates on the neutral topology before unevenness, tusk displacement, posing or wardrobe fitting. Never choose seams from the current camera or a moving normal.

| Surface | Parameterization and seam |
| --- | --- |
| Face, scalp and neck | Give grid vertices their original signed column and row IDs. Open the grid at the nape, unwrap around the skull, split a crown cap above the forehead and open the underside of the jaw toward the neck. Use a separate collar strip where the throat meets the body. |
| Eyelids, mouth and nostrils | Keep the outer boundary pinned to the corresponding grid opening. Map successive rings into nested rounded contours, preserving vertex order and the inside/outside corners. Give upper and lower closed-lip rim vertices distinct UV positions even at coincident 3D points. Split lining at the inner wet edge. |
| Ears | Parameterize by ring index and angle measured from the ear tip. Use separate front and back discs split along the rolled outer rim. Give each side unique export space. Anchor the tear mask to rim distance. |
| Eye, iris and pupil | Use a radial disc around the gaze axis for the visible iris and pupil, and a spherical band for the sclera with the seam behind the visible aperture. Weld equivalent pole samples in UV space. Keep the globe rigid under blinks. |
| Tusks, teeth and tongue | For each sweep use cumulative centreline length and unwrapped ring angle. Put seams inward and give the broken end its own cap. Separate teeth by arch, side and index. Split tongue top and underside. |
| Hair, beards, cloth and tools | Preserve existing metric grids. Run strand direction root to tip and cloth grain along panel length. Split only where an overlap, reversed winding or a discontinuity requires it. Give end caps independent space. |

**Deterministic solve**

1. Use the existing full grid IDs and [portrait sampling tables](../config/portrait.yaml) to address the same landmarks at every level. Store ring coordinates as normalized perimeter fractions with explicit corner anchors. Compute a reference layout from the neutral, unvaried anatomy of each family. Reuse it across identities and cache by topology, family, level and UV version.
2. Start with normalized cumulative arc length along reference rows and columns. Pin the nape, cap, jaw, ear roots and opening boundaries. Fix the two sides of each seam independently. Relax remaining vertices with positive inverse-edge-length weights on reference geometry. Use Jacobi updates in ascending source ID order, damping 0.5, at most 64 passes, stopping at maximum displacement below `1e-6` of island width. Reject steps that flip a triangle, halving the step up to eight times. A bounded solve is not an injectivity guarantee. Run P0 after solving.
3. For reduced levels interpolate reference parameters at retained row, column and ring fractions. Recheck the new triangles. Keep a deterministic split list by anatomical region for failing islands. If still invalid, retain the previous live material for that body and report the failed island. Reject a requested new-layout export with an actionable diagnostic. Never silently export overlapping bakes.
4. Split vertices by `(piece, sourcePoint, island, seamSide)`. Copy positions, smoothed normals, traits, detail, skin indices and weights exactly. Preserve the correspondence used by [portraitShift](../src/library/body/portraitShift.ts) until [buildParts](../src/library/buildParts.ts) has built the expressions. Both copies must receive identical blink, jaw and mood deltas. Preserve independent hard edges.
5. Keep `NpcMesh.uv` as the metric source for existing shaders. For procedural grids preserve physical repeat lengths. For anatomical zones derive canonical local coordinates from the reference layout with **fixed reference extents** per island. Retain the island ID and transform as compact chart metadata. Derive export UVs separately. If a separate CPU coordinate array is required, include its buffer in [npcTransferables](../src/library/npcMessages.ts) and cache accounting. Never mutate a cached source mesh or allocate a second live vertex stream just for atlas UVs.

**Exit** Zero positive-area UV overlaps and unintended flips in the target charts, unchanged triangle counts and rig weights, no drift across duplicate seams after animation. Initial stretch targets are p95 ≤ 2.5 on facial skin and ≤ 4 on curved secondary pieces. Log any region above 8. Keep near vertex growth below 10% and middle/far below 5% against the matching baseline. Revise seams before relaxing these targets.

### P2 · Pack the atlas and prevent bleed

- Keep the existing weighted and uniform shelf candidates. Begin with [appearance.yaml](../config/appearance.yaml) weights 1.65 for portraits, 1.2 for hands and held tools, 0.78 for minor regions, otherwise 1. Sort by descending padded height, width and stable island ID. Use the existing 18-step scale search. Measure actual region density after packing. Prefer weighted only if the face gains at least 25% and prominent panels retain at least 75% of their uniform density.
- Allocate `ceil(extentMetres × scale) + 2 × gutter` per axis. Use `gutter = 2^protectedMip`, initially 4 pixels at mip 0 for two reductions. Align padded bounds to that mip grid. Reserve half a texel at each content edge and include that inset in the fit and slope transform. For small atlases retry with fewer protected levels, report the change, then offer the smallest fitting size. Never reduce essential islands to zero pixels.
- Rasterize an integer owner ID and coverage per texel in the offline bake. Resolve subpixel slivers with a deterministic 2×2 supersample on failed charts. Fill gutters from the nearest covered texel belonging to the same island, confined to its padded rectangle. Break ties by source pixel index. Replace the global spread in [finishPicture](../src/library/three/finishPicture.ts). Preserve padded-row readback handling, abort checks and worker support.
- For owned mip generation average linear colour, renormalize decoded normals and reduce masks in linear space. Average squared perceptual roughness before taking the square root. Refill each mip's gutter independently. When a chart can no longer be isolated, fade to the material mean or a coarser shared tile. External GLB viewers may generate their own mip chains. Test those separately and avoid guarantees beyond the protected levels.
- Derive the surface tangent and bitangent from rest positions and **final** UV edges. Orthogonalize the tangent against the normal and store handedness for mirrored charts in exported tangents. Use the same convention when baking. For a height field in metres, transform the pixel-space height gradient with `transpose(J)` into the orthonormal surface basis, then form `normalize([-dh/dT, -dh/dB, 1])`. Convert framebuffer Y to UV Y once. Validate with a raised asymmetric ridge and its mirror. Do not copy screen-space derivatives across island edges.
- Confirm albedo and emission receive exactly one linear-to-sRGB conversion. Normal and material data stay linear. Preserve optional glow and the current export intensity convention. Keep the existing GLB path available for comparison.

**Exit** Test 512², 1024², 2048² and 4096² including the high-chart-count wolf. Require zero foreign owner contributions through protected mips on the internal path, no uncovered required charts, swatch error ≤ 2/255 per channel away from boundaries and normal angular error p95 ≤ 3° against the analytic ridge. Validate export row orientation and seam continuity on both backends.


### P3 · Build the material sources once

Split [surface.ts](../src/library/three/surface.ts) into shared material functions with separate consumers for live shading, reusable tiles and full export. Use [detail.ts](../src/library/body/detail.ts), [the look row](../src/library/look.ts) and existing seeded random streams. Add independent seed namespaces for new detail. Never consume a stream used by geometry or appearance.

| Output | Generate procedurally | Keep live |
| --- | --- | --- |
| Face and neck | Regional pore size, oil, pigment variation, lip ridges, under-eye folds, creases beside the nose and along the brow | Age and palette weights, expression compression, blush strength, scar placement, stubble and dirt |
| Ears and nose | Cavity and thin-tissue masks from cartilage rings, nostril depth and local thickness | Restrained warm backlighting gated by the thin mask, current light direction and skin colour |
| Eyes and teeth | Iris fibres in polar coordinates, limbal ring, softened sclera, ivory root stain and growth bands along tusks | Pupil direction, lid shadow, corneal highlight and wet lower rim |
| Hair and beard | Strand-direction field, breakup, root and tip masks, sparse coverage at the hairline | Hair colour, greying, seeded variation and broad anisotropic highlight on near characters only |
| Garments and tools | Warp and weft, leather grain, edge abrasion, seams, wood grain and metal micro-scratches in physical units | Dyes, heraldry, grip polish, repairs, wetness, occupation wear and environmental dirt |

**Skin recipe.** Generate a tileable, zero-mean pore field using a seeded periodic lattice with jittered pore centres. Start at 0.4–1.2 mm spacing and 0.02–0.06 mm relief, reduced on eyelids. Make the field periodic by wrapping cell indices before hashing. Evaluate distances across wrapped neighbours. Add low-frequency variation to oil and colour separately. Combine a shared smooth-age and lined-age field with a continuous age weight. Use the actual lid, brow, cheek and lip parameters for fold paths. Avoid a fixed horizontal stripe pattern or a scar shared by every member of a race.

Drive wrinkle intensity from existing expression weights. Fade compression at rest. Keep normal detail attached to the rest mesh as it deforms. Exclude animated wrinkles and wet highlights from the neutral albedo bake. Blend detail normals with a reoriented-normal method and normalize. Apply the existing footprint filter `smoothstep(1.5, 3.0, periodMetres / max(metresPerPixel, 1e-6))`. Transfer lost high-frequency normal variance into roughness using `r' = sqrt(clamp(r² + k × (1 − length(meanNormal)), 0, 1))`, initially `k = 0.25`. Measure the mean before renormalization.

**Occlusion.** Begin with landmark and curvature masks. For the optional offline reference, build a rest-mesh BVH once per shape, cast 16 deterministic cosine-weighted hemisphere rays per occupied texel at quarter linear resolution, offset the origin 0.2 mm along the normal and limit reach to 12 mm for faces or 30 mm for garments. Ignore the originating triangle and movable neighbours such as lids over eyes or collars over skin. Use `AO = 1 − mean(hit × (1 − distance / reach)²)`. Upsample within each chart using normal and position similarity. Compare against the cheaper masks. Bake only stable self-occlusion. Use one indirect-light attenuation term, audit existing vertex shade and cavity darkening, and never multiply baked AO into albedo twice.

**Hair and translucency.** Recover flow from the root-to-tip UV derivative, falling back to isotropic roughness at degenerate derivatives and distance. Keep the opaque hair mass. Try cutout flyaways only in the close tier after measuring overdraw, shadow parity and temporal shimmer. Approximate scattering with a bounded diffuse contribution on thin surfaces. Never bake sun, sky, eye glints, cast shadows or a studio light into a reusable map.

### P4 · Runtime architecture and budgets

Add `config/materials.yaml` to [the config generator](../scripts/generate-config.mjs). Validate power-of-two sizes, monotonically ordered tiers, positive budgets, valid modes and the supported mip range. Keep distances in [quality.yaml](../config/quality.yaml) and host overrides. These are starting settings to profile, not measured gains.

```yaml
schema: 1
uvVersion: 1
generatorVersion: 1
mode: procedural
protectedMip: 2
tiers:
  dialogue: { maxSize: 2048, unique: true }
  close: { maxSize: 1024, unique: false }
  middle: { maxSize: 512, unique: false }
  far: { maxSize: 256, unique: false }
cache:
  gpuMiB: 96
  cpuMiB: 32
  persistentMiB: 128
  maxPending: 8
  maxActive: 1
  uploadKiBPerFrame: 1024
  mainThreadMsPerFrame: 0.5
```

**Binding and formats**

1. Expose optional renderer settings `procedural`, `reduced` and `hybrid`, independent of generator revision. Default to the current path. A separate `debug` option selects UV checker, stretch, owner IDs, texel density, AO, roughness, normal, mask or residency views. Keep renderer settings out of recipe identity. Revisions 1–2 and creatures initially use their current shaders.
2. Start with two shared linear RGBA8 maps. Map A uses RG for tangent normal XY remapped to [0,1], B for perceptual roughness and A for cavity visibility. Decode XY with `2 × RG − 1`. Recover positive Z with `sqrt(max(0, 1 − dot(xy,xy)))` and normalize. Map B uses R for pigment variation, G for oil, B for thickness and A for a zone-specific layer mask. Decode the pigment multiplier as `1 + 0.3 × (2 × R − 1)`. The neutral defaults are `(0.5, 0.5, zoneRoughness, 1)` and `(0.5, 0, 0, 0)` respectively. Reuse the current palette, metallic response and emissive handling. Store actual base colour separately only for complete unique bakes and GLB.
3. Group same-size tiles in one array per map and tier, with a padded atlas fallback when the device or backend lacks the required format or layer count. Use a single shared texture set per live shader variant. Never index a separate texture or create a separate material per NPC. Check limits before allocation, including texture units reserved for motion, noise, shadows and the look table.
4. Build a render-only copy of the UV attribute for the hybrid material. For the portrait class, pack fixed reference island rectangles with a half-texel inset inside a unit square. Encode the shared body tile as `u = tileIndex + localU`, `v = localV`. Assign one integer per primitive, guard both ends of local U from rounding to the next integer and require float32 coordinates. Use `floor(u)` for layer selection and `fract(u)` for sampling. Compute gradients from the continuous interpolated coordinates before wrapping. Keep slot assignment stable until every geometry referencing it is released. Use tile zero for a neutral fallback. Give nonportrait surfaces their metric UVs. Keep CPU source coordinates for GLB. This preserves the 21-texel look row, current vertex layout and the separation between a shared body and an individual palette.
5. In [NpcCrowd.ts](../src/library/three/NpcCrowd.ts) share one material per active tier across all batches. A real far variant must omit expensive sampling, bump derivatives, strand highlights and micro-creases from the compiled graph. Multiplying their result by zero is insufficient evidence of an optimization. Keep body shape, pose texture, palette, shadows, fog and culling unchanged. Use mean roughness and filtered variation at distance. Keep the existing picture path for eligible bodies.

**Memory arithmetic.** For a square power-of-two RGBA8 map with full mips, bytes equal `4 × Σ(max(1, N >> level)²)` through 1×1. The table rounds to MiB and excludes render targets, alignment, copies and any optional emission.

| Edge | Two shared RGBA8 layers per tile set | Three RGBA8 maps per full bake |
| ---: | ---: | ---: |
| 2048 | 42.67 | 64.00 |
| 1024 | 10.67 | 16.00 |
| 512 | 2.67 | 4.00 |
| 256 | 0.67 | 1.00 |

Six distinct 2048² three-map sets cost about 384 MiB. Treat 2048 as a ceiling for one selected speaker or an explicit export. Never allocate one per resident. On a 96 MiB incremental budget, one full 2048 set, one shared 1024 pair, four 512 pairs and four 256 pairs total about 88 MiB before scratch space. Reserve scratch and simultaneous old/new levels **before** admission. Downgrade or defer if they will not fit. Count allocated array capacity, including empty layers. Report existing motion, picture and geometry memory separately. A picture strip already uses `48 × 64 × 12 × 2 × 3 × 4 = 884,736` colour bytes per look before padding and depth.

**Runtime break-even.** Measure generation and upload GPU time for each set once, then saved GPU milliseconds per visible frame at a fixed instance count. Calculate `breakEvenFrames = ceil((generationGpuMs + uploadGpuMs) / savedGpuMsPerFrame)`. Reject the bake if savings are zero or negative. Compare with measured visible frames before eviction, including reuse by other residents. Track CPU generation, disk access, missed frames and extra memory separately. A short-lived passer-by should never block on a unique bake.

**Scheduling and invalidation**

- Keep the procedural character visible while maps arrive. Prioritize a selected speaker, then visible close bodies, then likely reuse. Coalesce identical requests. On cancellation drop one subscriber, abort the job only when the last subscriber leaves. Reject stale results by generation token on costume, town, tier or device changes.
- Use CPU workers for procedural tiles or render directly to reusable GPU targets for live generation. Never call the export canvas/readback loop on town entry. Stage bounded subregions when supported. A 2048² RGBA8 level is 16 MiB, so an indivisible upload cannot meet the example 1 MiB/frame budget. Defer that upload to loading or choose a smaller tile. Publish only complete mip chains at a frame boundary.
- Key shared tiles by schema, UV and generator versions, canonical settings digest, surface family, resolution, numeric format, backend compatibility and any seeded inputs actually baked. Add shape, equipment, level and pose-independent masks for unique detail. Add the entire normalized appearance including palette, cloth and skin for full-colour outputs. [shapeKey](../src/library/shapeKey.ts) deliberately excludes repaintable data. It cannot identify a colour bake.
- Keep a renderer-scoped, byte-counted cache with reference counts and least-recently-used eviction of unreferenced entries. Give shared arrays one owner. Release on disposal, abort, failed initialization and device loss. Keep [PartsCache](../src/library/three/PartsCache.ts) responsible for worker mesh buffers. Add a separate, optional IndexedDB tier only after warm replay shows a benefit. Validate header, dimensions, format and expected byte count on restore. Ignore corrupt entries, quota errors and unsupported storage without blocking play.
- Record requested, acquired, reused, evicted, downgraded and cancelled sets, resident and peak bytes, queue delay, generation time, transfer bytes and upload time. Bind a neutral fallback on failure and issue a structured warning once per failure class and asset key.


### P5 · Export, compression and recovery

1. Keep [exportNpc.ts](../src/library/three/exportNpc.ts) portable. Bake at the requested size in rest pose, with static colour in sRGB, normal RGB in linear space and ORM in linear space (R occlusion, G roughness, B metalness). For GLB, retain separate optional emissive output. Use the same UV set for occlusion and metallic-roughness and inspect the resulting texture references. Do not just fill R and assume the loader uses it.
2. Keep the live two-map layout separate from the GLB channel layout. Preserve recipe extras, rig, blink and speech targets, jaw translation, clip names, texture orientation and morph normals. Verify that chart duplication is reflected in every exported morph. Check the texture assigned to each material channel in an independent loader.
3. Preserve [renderState.ts](../src/library/three/renderState.ts) isolation and restore viewport, target, tone mapping and clear state on success, cancellation and failure. Test a live character moving while each pass compiles. Abort between passes and during worker dilation. Release look rows, temporary targets, bitmap handles and materials exactly once.
4. Establish uncompressed parity first. Evaluate optional KTX2 for reusable offline packs and cache distribution only after verifying the target loader and backend. Prefer higher-fidelity encoding for normals and masks. Compare GPU-resident bytes, download, decode, first frame and normal error. Keep lossless fallbacks. PNG or WebP file savings alone do not count as lower GPU memory. Do not run a heavyweight encoder during the town walk.
5. Keep the default GLB usable with existing viewers. Put compressed export behind an explicit option and report any required extension. Reject a compressed variant if angular error exceeds P2 or the neutral swatches shift by more than two 8-bit values per channel.

**Exit** Export and reload a near speaker and middle and far townsfolk. Compare neutral, open mouth, blink, turn, walk and loop boundary wherever the tier supports them. Run the existing creature export checks and a cancelled export followed by a successful retry.

### P6 · Integrate one library build into both applications

| Project | Entry points | Required behaviour |
| --- | --- | --- |
| NPC Lab | [PersonScene](../src/engine/PersonScene.ts), [PlazaScene](../src/engine/PlazaScene.ts), [parameters](../src/ui/parameters.ts) | Add mode, tier lock, debug view and cold-cache reset. Keep the selected recipe unchanged across comparisons. Show actual material, bytes, cache state and draw counts. |
| [Population Simulator](https://github.com/danielsobrado/drusniel-population-simulator/tree/main/lab) | `lab/config/dressing.yaml`, `lab/src/town/dressing.ts`, `lab/src/scene/providers/people.ts` and `lab/src/scene/TownCrowd.ts` | Apply one quality policy to named residents and passers-by. Preserve mapped ancestry and separately selected equipment. The current provider sets `gone: 220` and its town path does not call `crowd.paint`. Record the far mesh fallback. Treat enabling painting as its own experiment. |
| [World Builder](https://github.com/danielsobrado/drusniel-world-builder/tree/main/src/editor/people/made) | `config/exploration.yaml`, `ExplorationConfig.js`, `MadePeople.js`, `planTownBodies.js` and `npcLibrary.js` | Keep lazy loading, capped shared bodies, separate palettes, stand-ins and retry. Preserve the existing paint call. Confirm two residents sharing one body can wear different dyes, dirt and age treatments without duplicate texture allocations. Update the integration guide and `docs/status.md`. |

**Distances.** [quality.yaml](../config/quality.yaml) specifies closer-body thresholds of 5.2/6.5 m and a maximum of six where the close system is used. Standard crowd bodies switch from middle to far at 13 m and may become pictures at 45 m with a 3% band. Respect host overrides. Test both directions across each boundary. An unpainted or unsuitable picture falls back to the far body. Do not force the dialogue material onto a middle mesh or assume that a queue priority of `close` requests a near mesh.

**Release sequence**

- [x] Revision 3 recipes select the anatomical UV path. The layout version is in the builder key. Recipe semantics remain unchanged. The layout ships with the library so use the paired package and lockfile for an exact rollback. Never combine older mesh buffers with new expressions or baked images.
- [x] Material previews in the Lab are opt-in. The live tile cache belongs to one renderer and one loaded library version. Recreate crowds and repaint pictures on upgrades.
- [x] Simulator and World Builder use the same library commit. Procedural shading is the default in both. The ancestry switches are independent.
- [ ] After final visual and performance approval, enable accepted tiers individually. Keep the simplified far variant if it wins without shared maps. Keep procedural shading wherever the hybrid option loses. Expand to other races only after checking their palettes and anatomy.
- [ ] Roll back through `mode: procedural`, release new texture sets, discard mismatched derived entries and repaint pictures. Keep `anatomy: []` as a separate fallback for head geometry. If the package itself fails, revert both dependency pins and their lockfiles together.

## Verification and release gates

### Focused checks during implementation

Use the smallest group that covers the files changed. Use these as review targets. The executed subset is recorded above.

| Step | Checks to add | Existing regressions to run |
| --- | --- | --- |
| P0–P1 | `tests/uvLayout.test.ts` covers contact, fold, mirroring, mouth closure, identity, level correspondence and duplicated weights | `tests/portrait.test.ts` and `tests/faceEyes.test.ts` |
| P2–P3 | `tests/bakeChannels.test.ts` covers ownership, mip padding, padded readback, normals, sRGB, neutral masks and seeded tiles | `tests/appearance.test.ts` and `tests/export.test.ts` |
| P4 | `tests/materialCache.test.ts` covers identical subscribers, cancellation, stale results, byte caps, repaint, two palettes on a body and disposal | `tests/builder.test.ts` and `tests/crowd.test.ts` |
| P5–P6 | Extend the package consumer and both host integration tests with rollback and fallback cases | `tests/pack.test.ts`, `lab/tests/residentActivities.test.ts` in the simulator and `test/library-people.test.js` in World Builder |

Run from the NPC checkout as applicable. Generate configuration before the checks when YAML changed.

```sh
npm run generate:config
npm run check:config
npx tsc --noEmit
npx vitest run tests/uvLayout.test.ts tests/portrait.test.ts tests/faceEyes.test.ts
npm run check:uv
npm run pack:check
```

### Final visual QA · deferred

1. Use a fixed exposure, lens, resolution and clock. Capture A/B/C/D with identical IDs and recorded settings. Start at 0.7 m and 2 m. Include front, three quarters, true profile, underside, ear back and a moving orbit. Repeat in noon, overcast, doorway, dusk and torchlight. Include one bald face and one hooded face per target race.
2. On the orc inspect brow compression, nose wings, gum line, tusk stain, scar and beard roots. On the goblin inspect ear tips, bowl, nose bridge, lid closure and iris. Confirm dark elf skin stays blue-grey. Reject a repeating pore stamp, a light painted onto the face, mirrored scars, crawling hair, detached wrinkles or dark halos at seams.
3. Scrub talk, blink, anger, smile, farming, selling and sparring. Check that fine detail follows motion and that the lower lip never inherits the opposing lip's texture. Verify cloth grain, grip wear, metal reflections and grime in motion. Repeat the talk loop in a separate GLB viewer.
4. In both hosts visit a quiet settlement and a busy market. Follow the same worker past the camera, then approach and retreat across the actual configured bands. Record a cold visit, warm revisit, town exit and return. Test missing storage, worker abort, device recreation and a failed picture paint. Include a crowd where multiple palettes share a body.
5. Store each failed case with the normalized recipe, all three SHAs, settings digest, seed, camera, lights, pose time, tier, backend, hardware, driver, screenshot and an annotated crop. Attach the raw timing JSON and a short acceptance decision per tier. Keep generated captures outside source control unless deliberately selected for the review.

### Performance protocol and decisions

Use native WebGPU on the RTX 4080 and WebGL fallback separately. Disable adaptive resolution, fix the viewport at 1920×1080 with pixel ratio 1 and record shadow and post-processing settings. Replay the same 60-second route three times per mode, alternating order. Keep cold startup results separate. Warm up for 10 seconds before measuring steady-state runs. Include a portrait, a 128-resident plaza, a far-heavy view and both host routes. Match body, triangle, shadow and picture counts across modes. Report the median of run-level p50, p95 and p99 metrics and retain each worst frame.

The following are proposed engineering gates. They are not observed improvements.

| Measure | Acceptance rule |
| --- | --- |
| Correctness | P1 and P2 checks pass. No missing material, visible seam, broken animation or identity change. No new shader errors on either backend. |
| Geometry and batching | Keep [trade budgets](../config/quality-tests.yaml). No extra per-resident draw calls, vertex streams or shader variants per profession. Report total draws and compiled pipelines including shadows. |
| Shading benefit | For the targeted crowd tier seek ≥ 10% lower median NPC GPU pass time against A and a repeatable advantage over C. If C is within 3% of D, ship C for that tier. Compare D against B to isolate surface work. |
| Frame pacing | No more than 3% regression in warm p95 frame time or 5% in p99 on either backend. Report cold time to first visible NPC, first fully detailed NPC, new long tasks and upload spikes. Block default enablement if first visible NPC regresses by more than 5%. |
| Resource lifetime | Stay under configured peak budgets including transient allocations. After 20 town reloads and 10 cancelled exports, live rows, pending jobs and texture references return to baseline after eviction. No upward trend in retained bytes. |
| Measurement limits | If GPU timestamps are unavailable, record CPU submission and matched whole-frame timings separately. Mark the GPU claim unverified. A software renderer or a triangle count cannot establish hardware speedup. |

**First implementation commit** Add the four-fixture audit, the synthetic overlap test and the chart ownership report. Preserve the failing baseline measurements as comparison data. Follow with the face layout and its animation tests before building a runtime cache.
