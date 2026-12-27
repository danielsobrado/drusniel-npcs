# Procedural NPC Lab quality roadmap

**Reviewed 26 December 2026** · [Source at d539eaa](https://github.com/danielsobrado/drusniel-npcs/tree/d539eaa5282be2a1ba65b6d678ccb1f9c9fc8f76) · **Status** Proposed. Only the CPU audit below has been run for this plan.

**First milestone** — Walk towards a working smith, watch the hammer hit the anvil, edit the face without losing the pose, then export and reopen the same character. A second pass follows a guard carrying a spear and shield. These two examples exercise facial identity, hands, clothing contact, materials, animation, crowd transitions, editor responsiveness and GLB fidelity in a single workflow. Use them to prove the shared systems, then apply those systems to every trade and creature.

Preserve the hand-shaped, stylized fantasy look. A player should recognize an individual in silhouette, see their trade in the cut and condition of their clothes, and recognize the same face when it turns, speaks or changes expression. Spend the first extra triangles on the mouth, eyes, hands and garment outlines. The current generator already spends about 47k triangles on a typical close person.

## Delivery order

Check an item only when its acceptance evidence is linked in the last column. Split work by row so a regression can be reverted independently. Effort estimates describe relative complexity. S is a localized change, M crosses a few modules, L needs coordinated generator, renderer or interaction work.

| Done | ID | Deliverable | Depends on | Effort | Evidence to attach |
| --- | --- | --- | --- | --- | --- |
| [ ] | P0.1 | Repeatable fixtures and measurements | — | M | CPU report, reference sheets, device traces |
| [ ] | P0.2 | Crowd visibility, capacity and continuous movement | P0.1 | M | Boundary replay and fault tests |
| [ ] | P0.3 | Responsive editing and export lifecycle | P0.1 | M | Interaction trace, cancel and retry tests |
| [ ] | P1.1 | Stable identity, expressive heads and hair | P0.1 | L | Blind portraits and dialogue reel |
| [ ] | P1.2 | Body, clothing layers and trade detail | P1.1 | L | Fit matrix and silhouette sheets |
| [ ] | P1.3 | Rig deformation, grips and ground contact | P0.2, P1.2 | L | Contact and strain report |
| [ ] | P1.4 | Materials, lighting and baked texture fidelity | P0.3, P1.1 | L | Material turntables and GLB comparisons |
| [ ] | P1.5 | Discoverable editing, inspection and export | P0.3 | M | Task replays and human findings |
| [ ] | P2.1 | Distinct creatures and believable crowds | P1.2–P1.4 | L | Gait sheets and plaza walks |
| [ ] | P2.2 | Measured performance tuning and scaling | P0.2–P0.3, P1, P2.1 | L | Paired device reports |
| [ ] | P3 | Package, compatibility and rollout | All above | M | Acceptance record and rollback check |

After P0.1, start P0.2 and P0.3 independently. Begin the UI work as soon as the slow paths have measurements. Run focused performance checks in every row. Reserve the full hardware matrix for milestones. A failed gate stays open with its seed, evidence and next action.

## What is actually in main

- [The library](library.md) builds people and creatures from deterministic recipes, with a renderer-free core, worker builds, a Three.js adapter, a shared material and GPU-skinned crowds. Keep all four package entry points. Keep code-generated assets and the WebGL 2 fallback.
- The [race sheet](images/races.jpg) shows strong height differences. Identical guard uniforms make it useful for comparing proportions, while broad flat tabards, straight hems and similarly upright poses give little information about the wearer. The [plaza](images/plaza.jpg) shows why silhouette and value contrast matter more at distance than fine weave. The [creature sheet](images/creatures.jpg) calls for individual framing as well as a shared scale view. These are observations from checked-in images, not fresh renders.
- [The Lab image](images/lab.jpg) shows a central stage, two side panels, a tool rail and six variations competing for space. The editor already supports body dragging, locks, undo, A/B, search, project files and mobile sheets. [The usability protocol](usability-test.md) has no participant results. No usability scores, native GPU timings or export timings are claimed here.

### Measured CPU baseline

One deterministic example per preset and kind, with all three levels built from the same DNA. Nearest-rank percentiles. The [reproduction block](#reproduce-the-cpu-audit) runs against the repository sources. The measurements cover this sample only.

| Group | Level | Median triangles | p95 triangles | Maximum | Median mesh array bytes |
| --- | --- | ---: | ---: | ---: | ---: |
| 63 trades | near | 47,424 | 56,862 | 57,884 | 2,376,484 |
| 63 trades | middle | 12,734 | 14,837 | 15,465 | 683,892 |
| 63 trades | far | 3,736 | 4,707 | 5,235 | 211,432 |
| 11 creatures | near | 32,400 | 57,456 | 57,456 | 1,674,068 |
| 11 creatures | middle | 8,171 | 11,717 | 11,717 | 468,652 |
| 11 creatures | far | 2,953 | 4,213 | 4,213 | 184,424 |

- All 222 meshes returned an empty `checkRig` result. This checks structure and weights. Pose quality, intersections, renderer behavior and memory residency require separate tests. Bytes above count typed arrays only.
- **Culling risk.** At distances of at least 30 m, [NpcCrowd](../src/library/three/NpcCrowd.ts) tests a sphere of radius 1.4 m, centred 1 m above the ground. Sampling the far mesh at eight phases of each supported clip put vertices outside this sphere for 4 of 63 people and 7 of 11 creatures. The wyvern reached **6.322 m** in flight and the drake **5.491 m**. This proves under-bounding. A camera replay must establish visible clipping.
- **Foot movement.** Repeating the left toe measurement in [motion.test.ts](../tests/motion.test.ts) on all 63 trades gave 14.10 mm median and 17.25 mm p95 forward range during the sampled stance. This excludes sideways slip, ground slope, turns and the sole surface.
- **Texture density.** At 2048² the near atlas scale ranged from 429 to 1,013 pixels per metre for people and 206 to 961 for creatures. The wolf had 305 near charts. A 5.2 mm thread period at 429 px/m occupies only 2.23 texels before mip reduction. Improve chart allocation and filtering before increasing default texture size.

## P0.1 — Establish the comparison set

1. Promote the audit below to a test utility. Keep the 74 IDs fixed. Add six races × three race-relative ages (adult, midpoint, old) × two presentation endpoints, plus midpoint and extreme body overrides. Add explicit pairwise coverage for helmets, braids, beards, cloaks, packs, aprons, shields, long weapons, torn ears, tusks, patches, scars and gloves. Test every kind, including the two winged forms. Keep unsupported combinations as validation fixtures.
2. Add `config/quality.yaml` for runtime thresholds and `config/quality-tests.yaml` for seeds, camera paths, test budgets and review views. Extend [generate-config.mjs](../scripts/generate-config.mjs) and its stale check. Validate ranges, unique IDs, units, references and monotonic LOD thresholds. Keep the test data outside published bundles. Give each new subsystem a small module and a typed configuration reader.
3. Extend [MCP photography](mcp.md) and `src/dev/photograph.ts` for locked lighting, framing, animation phase, pixel ratio and exposure. Capture front, profile, rear, three-quarter, face, hands and feet. Use studio, overcast, sunset and night. Save matched neutral clay, unlit base colour, roughness, normals, shaded and silhouette views. Freeze springs and gaze for stills. Record separate moving clips with springs enabled.
4. Save commit, normalized recipe, generator revision, backend, effective resolution, device, browser, driver, lens, light, frame, selected LOD and measured values with every result. Compare on the same backend. Keep representative small sheets in docs and full runs as build artifacts. Surface missing measurements as **unmeasured**.

**Pass** when two clean builds of the same seed give the same normalized DNA, indices, chart assignments and bone maps. Compare vertex arrays within 1e-6 m on the same runtime. Establish noise limits from repeated unchanged renders before using image differences. Never approve a visual change by updating snapshots alone.

## P0.2 — Prevent disappearances and animation jumps

Work in [NpcCrowd](../src/library/three/NpcCrowd.ts), [CrowdPictures](../src/library/three/CrowdPictures.ts), [PlazaScene](../src/engine/PlazaScene.ts), `motion/bakeMotion.ts` and `three/BeingObject.ts`.

1. **Derive bounds from motion.** For every retained bone collect an AABB of rest vertices with positive weight, using the same far-to-middle remap as rendering. For each of the 32 baked frames of each supported clip, transform the eight corners by the corresponding skinning matrix and union them in character space. Cache that box per look. Normalized nonnegative weights and the current linear matrix blends stay inside the union. Include the impostor quad when active. Yaw-transform its centre and use half the box diagonal plus a small configurable margin for the frustum sphere. Keep any extra shadow allowance separate. Use the same coordinate system for culling and drawing, including translated or rotated crowd groups. Revisit the proof if skinning changes.
2. **Handle capacity explicitly.** `join` accepts more people than the per-level `copies` buffers hold. `update` currently skips overflow. Treat `copies` as initial capacity, grow in bounded pages before writing, and count extra draws and bytes. If a configured hard cap would be exceeded, fail at admission with a clear error. Exhausted picture slots must fall back to geometry. Reject a clip absent from that mover before `bakedRow` can return a negative offset.
3. **Carry pose across tiers.** The plaza promotes at 5.2 m, keeps up to six close actors and releases beyond 6.5 m. A fresh object starts at its DNA phase. Transfer current clip, normalized phase, speed, yaw, palette, time and blend state before hiding the batch instance. Keep one phase clock, advance once per tick and reset secondary motion on teleport. Preserve the instance until the close mesh is drawable. On failure evict the rejected mesh promise and pending slot, log the look and retry with bounded backoff.
4. **Stabilize transitions.** Retain the current 13/45/140 m defaults for existing callers. Add a small hysteresis band for middle/far and far/picture. Test a screen-size option in the Lab using projected bounds and camera zoom. Keep geometry for unsupported actions, steep views and large wings. Avoid double shadows during handoff.

**Pass** with `copies + 1` identical visible actors, all hidden, mixed species, bad clips, delayed and failed builds, and repeated camera sweeps through each boundary. At every tick reconcile joined = hidden + culled + middle + far + pictures, counting replacements separately. Sweep all frustum edges against a culling-disabled reference, including flying and spear cases. Require zero missing visible actors and phase error ≤ one baked frame at handoff.

## P0.3 — Make edits and exports interruptible

[App.ts](../src/app/App.ts) already coalesces drags and previews a lighter body. Opening Export still builds three meshes synchronously for counts. [exportNpcGlb](../src/library/three/exportNpc.ts) then builds the selected mesh again. [VariationPictures](../src/engine/VariationPictures.ts) discards obsolete output after worker work has started.

- Open the export dialog immediately. Snapshot recipe, level, revision and filename together. Show counts as they arrive. Add a worker-backed prepared-mesh path to the Lab and reuse the exact matching mesh for export. Preserve the existing standalone `exportNpcGlb` API. Do not retain all three levels after closing.
- Extend [NpcBuilder](../src/library/three/NpcBuilder.ts) with a bounded queue. Order work as active edit, explicit export, visible close actor, visible variations, then warmup. Keep one latest pending preview per editor. Cancel superseded work before dispatch, ignore stale completions and release their resources. Prevent starvation by reserving a worker for interactive requests while dragging when multiple workers exist.
- Key cached geometry by geometry-affecting DNA, rig/config revision and LOD. Reuse `PersonScene.shapeKey` only after testing every excluded field. Key motion independently by rig, proportions, manner, equipment and clip revision. Deduplicate in-flight requests. Use byte-limited LRU eviction and immutable mesh arrays. Never transfer an owned cache buffer away. A worker crash must reject its jobs, clear keys and allow a fresh request.
- Serialize access to shared renderer state for photography, atlas baking and previews. Restore target, clear state, tone mapping and viewport even on failure. Move the CPU dilation and encoding work off the UI thread where supported. Bound scratch buffers, release per-pass materials in `finally` and check for cancellation between stages. Expose Building, Baking, Packing, Checking, Done and Retry. Keep settings on error. Closing must explicitly cancel or show a continuing job. Prevent duplicate downloads.

**Pass** when 100 rapid edits with six variations pending end on the exact final recipe, one drag is one undo, palette-only edits generate no mesh jobs, and opening Export performs zero synchronous mesh builds. Interrupt each export stage, change subject, simulate worker failure and retry. Verify no stale file, orphaned promise, leaked look row or stuck render target. Use the timing limits below.

## P1.1 — Give each character a recognizable face

Start in [resolveNpc](../src/library/resolveNpc.ts), [HeadShape](../src/library/body/HeadShape.ts), `body/buildHead.ts`, `body/faceField.ts`, `body/hair.ts` and `three/FaceLayer.ts`.

1. **Keep identity stable.** Separate recipe schema from generator revision. Preserve existing draws and defaults for old recipes and share links. Give new shape controls independent named seed streams. Persist an explicit revision when a new distribution would change existing characters. Support preview, upgrade and undo. Round-trip through project, link, worker, simulator adapter, GLB extras and package consumer.
2. **Change structure before surface detail.** Today `faceOf` samples most traits around a race mean with one spread. Add bounded, correlated controls for cranium length, cheek width, orbital depth, eye spacing, nose bridge and projection, muzzle depth, jaw angle and chin projection. Store centre, range and a small set of shared factors in `races.yaml`. Compute each trait from its centre + weighted independent factors + residual, then clamp once. Explicit overrides win. Resolve landmark constraints before meshing so sockets, tusks, hair, headwear and expression fields share the result. Keep age, race and trade independently editable.
3. **Rework the mouth and eyelids.** Keep the existing distance-field skull. Replace only the close mouth patch with matched upper and lower boundaries, lip thickness, inner lining, a dark cavity and restrained tooth arcs. Pin upper teeth to Head and lower teeth to Jaw. Reuse the boundary ring, restore normals across its join and keep vertex indexing fixed across expressions. Place lids on the globe, taper their outer weights into the socket, add a lid rim and tear line, and close the blink over the cornea. Test looking up, down and sideways with a patch and with facial hair.
4. **Build expression layers.** Preserve calm plus the seven named targets. Separate brow and cheek emotion from jaw opening, lip closure, rounded and wide speech shapes and blinks. Add optional timed viseme weights while retaining the current speaking fallback. Use maximum for competing jaw openings, apply lip closure last, normalize competing lip weights and recompute affected normals. Export a manifest of morph names and their associated jaw/lid poses so a GLB consumer can reproduce the live result without double movement.
5. **Shape hair in masses.** Use the existing hairline and lock curves to build a root cap, large directional clumps and a few tapered silhouette strands. Derive parting, curl, temple recession, grey distribution and beard direction in scalp coordinates. Constrain roots to the head, clear hats and ears, and anchor moustache and beard motion to lip and jaw landmarks. Retain the big shapes at middle and far. Keep opaque geometry and one material.

**Pass** with 24 matched neutral portraits across races and ages, each shown bareheaded, dressed, side-on and speaking. No open seams, visible eye breakthrough, exposed tooth strip at rest or floating beard. Review identity by matching a side view to one of four front views of the same race and age band, with hair and outfits hidden. Proposed target ≥80% correct over 48 shuffled trials. Record sample size and misses. A trade change through `withTrade` must preserve identity fields exactly.

## P1.2 — Improve anatomy, garment fit and meaning

Extend [Cover](../src/library/clothes/Cover.ts), `body/Torso.ts`, `body/limbs.ts`, `body/hands.ts`, `clothes/outer.ts`, `clothes/gear.ts` and [wardrobe.yaml](../config/wardrobe.yaml).

- Build a reusable set of body and clothing surfaces with position, normal, tangent and thickness at a semantic location. Use the same shoulder, collarbone, elbow, wrist, pelvis, kneecap and ankle landmarks for shape, rig and attachments. Change cross-sections with flexion and taper instead of increasing all grid counts. Shape knuckles, thumb web, palm heel, nail beds and boot sole roll where visible.
- Resolve layers in order from body to underlayer, fitted garment, outer garment, straps and rigid attachments. Place the next surface at `support + normal × (thickness + ease)`. Fit belts along the actual waist and straps across shoulders. Make trim follow the finished edge. Consume conflicts in one rule table after merging overrides. Explain conflicts in the editor and preserve the original user choice for undo. Avoid per-trade coordinate offsets.
- Author folds at tension and compression points. Hang folds below restraints, compress at bent elbows and belt lines, pull cloth towards fasteners. Use a smooth distance falloff and a seeded wavelength per fabric. Clamp displacement against the inner layer. Keep major folds, cuff thickness and asymmetric hems in geometry. Put stitching and small wrinkles into the material. Remove fully hidden surfaces only when every required pose remains covered.
- Define reusable cut, fastening, repair, tool and wear profiles in the existing culture, climate, profession and wealth system. A smith gets soot near the dominant cuff, polish at the grip and apron repairs. A guard gets compression below straps, scratched shield edges and worn boots. Vary cut and practical equipment before colour. Preserve simulator IDs and explicit wardrobe locks. Surface unsupported ancestry or age mapping in import diagnostics.

**Pass** with every slot, extreme body fixtures and all seven non-neutral stress poses. Test signed separation at named seams, straps and support samples on the bent mesh. Exclude intended overlaps explicitly. Flag persistent penetration >2 mm or detached contact >4 mm for close review. Block any visible skin breakthrough, loose equipment or missing coverage. Verify recognizability from greyscale silhouettes and the matched six-race guard line-up.

## P1.3 — Make movement hold up in close-up

Keep the current humanoid 55/25/19 skin palettes, forearm twist, fingers, two-link limb solver and modular animal rigs. Work in [solve.ts](../src/library/motion/solve.ts), [gait.ts](../src/library/motion/gait.ts), `rig/hold.ts`, `motion/springs.ts` and [checkRig.ts](../src/library/rig/checkRig.ts).

1. **Measure deformation by region.** Extend `strainOf` beyond whole-body area. Report rest-area-weighted stretch, collapse, edge strain and folded triangles by joint, garment and side. Compare posed normals with the expected skinned orientation. Filter pre-existing degenerate triangles separately. Attribute using all triangle weights. Show the worst frame and affected vertices in Check. Keep the existing test thresholds while adding local limits derived from reviewed fixtures.
2. **Correct weights first.** Blend influences smoothly along normalized distance to joints. Merge duplicates after LOD remapping, keep the strongest four and renormalize. Preserve volume at shoulders, elbows, groin and knees with angle-driven correctives only where weight tuning fails. Start with a smooth ramp between measured bend angles. Validate corrective shapes through live, baked and exported paths before enabling by default.
3. **Plant the foot.** Add an optional renderer-free ground sampler returning hit point and normal. Evaluate heel and ball anchors in world space. Capture the contact point at stance entry, interpolate heel-to-ball through roll, solve pelvis height within leg reach, solve knee with the existing pole and align the foot to the ground. Fade out at toe-off. Release on teleport, unreachable target or missing ground. Keep flat-ground, random-access `motion.at` deterministic. Hold contact history in the live controller only.
4. **Make tools meet hands and work surfaces.** Define grip, secondary grip, handle radius, impact point and support plane in tool space. Solve the dominant hand first, derive tool transform, solve the other hand as reachable, then curl fingers to the handle. Use the same anchors for geometry and tests. Author anticipation, impact and recovery for hammering. Test staff tip against ground and hammer head against target. The current staff test measures hand height.
5. **Keep animation consistent.** Both `bakeMotion` and `three/animation.ts` sample with `time: 0` and changing phase. Separate periodic clip motion from time-dependent gaze, blink and breathing. Bake a deterministic loop-safe subset, explicitly documenting live-only effects. Compare roots, wrists, toes and jaws at equal phase. For close characters add low-cost capsule limits for cloak/body and tail/leg collision to the existing substepped springs. Reset after a discontinuity.

**Pass** with both feet, walk and run at 0.6×, 1× and 1.4× natural speed, stops, turns, a 10° slope and a 10 cm step. Target p95 ≤10 mm horizontal drift of the active planted anchor on flat ground and ≤20 mm on the slope, ≤5 mm ground penetration, ≤5 mm grip error and ≤10 mm impact error. Report the old left-toe metric separately for continuity. Sample 32 phases per clip, plus contact transitions, at 30/60/120 Hz. Require no joint flips, loop snaps or unbounded springs. Replay real GLBs with root motion applied exactly once.

## P1.4 — Improve textures and lighting in the Lab and in games

The [surface shader](../src/library/three/surface.ts) already combines metric UVs, procedural noise, material zones, derivative filtering, height, roughness and cloth response. [bakeTextures](../src/library/three/bakeTextures.ts) reuses the graph. Keep one definition of each surface for both paths.

### A. Make each material read at the right distance

| Material | Form and colour at middle distance | Close detail and motion check |
| --- | --- | --- |
| Skin and eyes | Use existing skin palette, regional flush and soft cavity occlusion. Preserve the blue-grey of dark elves in shadow. | Align creases with brow, lid and mouth masks. Add iris radial detail, a darker iris rim and a moving corneal highlight driven by light direction. Check profiles, blinking and night. |
| Hair and beard | Preserve mass, parting and root-to-tip value across LODs. | Derive tangent from lock direction. Test a broad directional highlight, with a rough isotropic fallback. No glitter at glancing angles. |
| Linen, wool, dyed cloth | Separate fabric weight, faded panels, stretched seams and repaired patches. Keep pattern scale in metres. | Orient warp and weft along each cut. Vary roughness with thread direction. Fade weave before it aliases and retain average brightness. |
| Leather, wood and steel | Place oil where hands grip, abrasion along rims, grain along handles and oxidation in exposed recesses. | Align fine scratches with use. Use separate exposed-metal and dielectric dirt masks. Transfer unresolved mail links to average colour and roughness. |
| Fur, scales, horn and wing | Use region-specific growth direction, belly transitions, plate overlap, horn rings and wing rib tension. | Taper clumps at the silhouette, align scales along limbs and keep membrane pattern attached during a flap. |

- Keep `MeshDraft.traits` and the 21-texel look row compatible. Add semantic chart tags for face, hands, garment, tool and hide. Put masks in existing channels only where zone semantics allow. Version any new layout across worker messages, look table, shader, picture capture and bake. Avoid a unique shader per trade.
- Use feature size in metres divided by footprint in metres per pixel. Start with `smoothstep(1.5, 3.0, period / max(footprint, epsilon))` as detail weight. Fade high frequency normals and transfer variance into roughness. Audit descending-edge `smoothstep` calls on both backends and express inverse ramps explicitly. Test a slow zoom and orbit with fixed exposure.
- Add a neutral procedural reflection environment to the Lab, with broad sky and ground gradients and a studio softbox. Reuse it across subjects. Keep studio exposure fixed in comparisons. Use contact shadows under planted boots and soft local occlusion under collars and belts. Prevent double-darkening from vertex shade, baked colour and scene shadows. Do not bake light direction or catchlights into albedo.

### B. Give important charts more pixels

1. [atlas.ts](../src/library/three/atlas.ts) uses one scale and a three-pixel gutter. Start with linear chart weights of 1.8 for face and eyes, 1.3 for hands and held tools, 1.0 for outer garments and hide, 0.65 for concealed or minor surfaces. Use a single deterministic shelf order by weighted height, width and original index. Binary-search the largest shared scale that fits the requested resolution. Preserve the old uniform layout as a comparison.
2. Keep procedural UVs in metres. Write packed UVs with each chart's actual scale. Supply that scale to the baked normal calculation. Test a raised asymmetric ridge and a mirrored chart to catch inverted green channels, flipped rows and incorrect normal strength. Measure usable coverage and pixels per metre per region. If the face gains <25% over the uniform baseline or a visible large panel loses >25%, rebalance or revert that recipe to uniform packing and report it.
3. Replace unconditional four-round colour spread with chart-owned dilation bounded by padding. Start with a four-pixel guard on each side for two mip reductions. Check coverage at 512, 1024, 2048 and 4096, including the 305-chart wolf. Detect overlaps, empty charts, mip bleed and unrepresentable packs. Offer the smallest fitting size on failure.
4. Replace the approximate `pow(1/2.2)` conversion with a tested linear-to-sRGB path exactly once for base colour. Keep roughness G, metalness B and normals linear. Currently glow is folded into base colour at 0.4 strength. Export a separate emissive map only when needed. Preserve hue and document any intensity limit. Compare uncompressed first, then short numbers, Meshopt and optional WebP. Preserve lossless normals and masks when compression causes visible error.

**Pass** when the same neutral swatches survive uncompressed readback within two 8-bit values per channel away from boundaries, normal angular error p95 ≤3° against the analytic ridge, and all materials remain recognizable in matched light. Compare loader output against the Lab with identical camera, pose and exposure. Review seams at the nape, wrist, cloak, wing root and mouth while moving. Report expected differences such as view-dependent sheen separately.

## P1.5 — Make the Lab easier to learn and faster to operate

Work in [Shell](../src/ui/Shell.ts), `Inspector.ts`, `LibraryPanel.ts`, `VariationStrip.ts`, `Sheet.ts`, `ScrubFields.ts`, [ExportDialog](../src/ui/ExportDialog.ts), `app/BodyDesk.ts`, `app/ProjectStore.ts` and `src/styles/`.

| Task | Proposed change | Observable pass condition |
| --- | --- | --- |
| Find and dress someone | Keep one search for names, roles, realm and synonyms. Explain “Same person” and “Somebody new” with a preview of what changes. Add current subject and active filters above results. | An innkeeper can become a smith without losing the face. Empty search offers Clear filters. |
| Edit a face or body | First-use hint on hover or tap, selected part outline, matching inspector section, labeled drag axes and numeric entry. Separate camera orbit from edit with a drag threshold and a visible exit. | Nose and shoulders can be changed by pointer, keyboard or touch. Escape or pointer cancellation restores the pre-drag state. |
| Explore alternatives | Put locks and strength next to variations. Show manual versus automatic locks, changed settings and group reset. Give A/B buttons meaningful labels, synchronized framing and an explicit keep action. | Two undos restore the exact prior recipes, locks and variation set. A/B preserves pose, lens and light. |
| Inspect motion and defects | Add play, pause, frame step, speed and contact markers to the existing scrubber. Link Check warnings to the worst frame, bone, material or LOD. | Selecting a problem frames the affected region. Leaving Check restores the working view. |
| Use a phone | Show one resizable sheet at a time. Leave the selected region visible above the sheet and keyboard. Collapse variations to a labeled drawer in landscape. | No clipped primary action at 360×800, 800×360, 768×1024 or 200% zoom. Aim for 44 CSS px touch targets. |
| Save, share and recover | Indicate saved, unsaved and storage-unavailable states. Preserve existing file formats. Offer copyable link or recipe download if sharing fails or exceeds the configured limit. | Private storage, malformed files, denied clipboard and cancelled share leave the current project intact. |
| Export | Offer Compatible (near, 2048, plain), Game (middle, 1024, Meshopt), Smallest (far, 512, Meshopt with WebP where smaller) and Custom. Show decoder requirements, actual counts, absent morphs and selected clips. | No promise of expressions on far meshes or creatures. Errors remain actionable and choices survive retry. |

Make every icon operable with a visible focus ring and accessible name. Announce selection, progress and errors without announcing every drag tick. Disable global shortcuts in editable controls and dialogs. Provide keyboard alternatives for drag and pinch, reduced camera motion and a high-contrast selection outline. Verify focus restoration after closing overlays.

**Pass** by automating the nine [existing tasks](usability-test.md) through the browser with semantic locators and exact state assertions. Correct task 5 before recruitment. Its wording asks for a scar and the rubric accepts an eye patch or blindness. Ask for a patch on a specific side, or require an actual selectable scar. Run ≥5 discovery sessions, fix blockers affecting two participants, then ≥12 fresh sessions before reporting a score, with at least one third on phones. Target ≥90% unassisted completion overall, mean SUS ≥80.3 and raw TLX <43. Report per-task failures and range. Browser automation cannot supply human scores.

## P2.1 — Give creatures and towns individual character

- In `creatures/CreatureFrame.ts`, `creatureRig.ts`, `gaits.ts` and `solveCreature.ts` derive shoulder travel, paw or hoof pivot, spine bend and neck carriage from body plan. Contrast the horse's weight transfer with a wolf's flexible back, a bear's planted paw and a wyvern's folded wrist. Drive wing tension from wing-finger spread. Use species-specific gait phase relationships from configuration. Keep seven ground clips and expose flight only to winged forms.
- In `Strollers.ts` retain the spatial grid and use body-derived footprint and turning clearance for different sizes. Increase the cell query range for large animals. Give talkers a shared focus, alternating speaker, listener gaze and pauses. Bind work stations to compatible equipment and reachable targets. Blend idle weight shifts with approach, turn, stop and work. Keep distant motion on baked clips.
- Separate a resident's stable identity from a reusable crowd look. Use the existing `recipeOfResident` adapter for authored residents. Preserve the selected silhouette, palette and identifying marks on promotion. For anonymous populations, choose compatible looks with a deterministic local repeat penalty. Track duplicate look-and-palette pairs within 3 m, grouped by role. Compare against identical seeds and population density. Keep persistent residents unchanged.

**Pass** with all 11 kinds in front, side and three-quarter views at matched screen size and physical scale. Check left/right footfall order, hoof contact, wing clearance, tail collision and silhouette at each LOD. In a 120-person walk require fewer adjacent identical pairs than the baseline where alternatives exist, no lost resident IDs and no tools striking empty air at assigned workstations.

## P2.2 — Performance budgets and experiments

These are proposed release targets. The interaction limits come from the [Lab protocol](usability-test.md). Establish timings on real hardware before making claims. Benchmark the production build at fixed resolution first, then repeat with [FrameGovernor](../src/engine/FrameGovernor.ts) active and report its scale distribution.

| Scenario | Repeatable workload | Target |
| --- | --- | --- |
| First use | Cold profile, open default person, orbit, open Face, drag | First editable frame ≤2.5 s on reference desktop. Report compilation and first-drag stalls separately. |
| Interactive editor | 30 repeated gestures while six previews refresh | p95 input to visible response ≤100 ms, p95 drag frame interval ≤33 ms, p95 new person ≤1 s |
| Character and line-up | Speaking portrait, six guards, then twelve varied people | Desktop p95 ≤16.7 ms per frame, mobile p95 ≤33.3 ms for a portrait and six people |
| Plaza and Walk | Lumeshire seed 1, 120 people, 8 animals, 14 human looks. Repeat with 500 and 1,000 people, 32 looks and 8 animals | Desktop p95 ≤16.7 ms at 120, ≤33.3 ms at 1,000. Mobile ≤33.3 ms at 120. Record all larger mobile runs as stress tests. |
| Packed export | Near guard, wolf and wyvern at 2048, Meshopt, timings per stage | p95 ≤10 s with progress. Report file size and peak memory. Verify decoded output. |
| Resource lifetime | 50 switches through person, creature, line-up and plaza, then 10 cancelled exports | After settling, no growth in live rows, pending jobs or owned GPU resources beyond documented cache caps |

Use an RTX 4080 desktop at 1920×1080 as the proposed reference, plus an integrated GPU and a physical Android device at a recorded resolution. Record WebGPU and forced `/?webgl` separately. Measure at least five cold starts, three 60 s warm runs after 10 s settling, and 20 completed exports per acceptance fixture. Use a fixed camera path with street-level turns, overhead views and a retreat beyond 45 m. The plaza radius is 17 m, so a walk within it alone cannot establish picture performance.

Report median, p95, p99, worst frame, long tasks, queue wait, worker CPU, transfer bytes, shader compilation, uploads, visible counts by tier, cache hits, GPU timing where supported, shadow and colour draws, triangles, texture allocations and JS heap where available. Do not infer GPU time from frame intervals. Keep cold outliers in the report even when the governor discards pauses.

### Optimize in measured order

1. **CPU and allocation.** Reuse the projection matrix, batch list and instance writes in `NpcCrowd.update`. Replace `chooseClose` filtering and full sorting with a bounded nearest-six selection, prioritizing visible actors. Reuse spatial cells in `Strollers`. Compare profiles before adding more spatial indexing.
2. **Shader cost.** Compare current `npcSurface` with a shared reduced far variant that omits subpixel relief and expensive unused features. Benchmark a human/creature split only if profiling shows a win. Preserve batching, cache compiled variants and count cold compile cost. In `crowdBones.ts` the general path requests up to 4 influences × 3 rows × 2 frames. Measure a two-influence far version after remapping. Reject if projected joint or silhouette error exceeds 1 px at the switch distance.
3. **Textures and memory.** A picture strip costs `48 × 64 × 12 × 2 × 3 × 4 = 884,736` bytes of RGBA8 colour per look before depth and padding. A humanoid pose block costs `256 × 25 × 3 × 16 = 307,200` bytes before page padding. Track actual allocated dimensions. Test 32 versus 33 looks at the 8192-row motion page boundary, mixed rigs and 37 total looks. Choose page dimensions from adapter limits. Skip or defer painting unused strips if measured setup and memory exceed savings. Keep far meshes as fallback. Verify stale paints cannot overwrite a new town.
4. **Visibility and shadows.** Keep detailed shadows near feet and work stations. Test distance-limited casters and cheap ground contact for distant pictures only where the loss is visible. Profile the shadow pass separately. Keep the existing idle invalidation path. Never reduce resolution to hide a CPU bottleneck.
5. **Adaptive quality.** Compare fixed high and balanced profiles first. On sustained GPU pressure reduce distant material cost, shadow frequency and internal resolution in that order. On CPU pressure defer previews and distant behavior. Keep the edited subject sharp when stopped. Restore one step at a time after a stable interval. Freeze all adaptation during screenshots and export.

**Release rule** — Compare interleaved baseline and candidate runs with the same visible actors, camera, lighting and resolution. Investigate p95 regressions >5% or peak memory increases >10%. Require a repeatable gain over run-to-run variation before keeping an optimization. Keep middle and far triangle p95 at or below the measured group baselines. Permit up to 15% near p95 growth only alongside improved blind review and passing device budgets. A faster frame caused by missing actors fails.

## P3 — Acceptance and publication

- **Per change** run the relevant existing Vitest files plus the new focused tests. Reproduce the failing case first. Include seed, normalized input, LOD, clip, phase and expected versus actual in failures. Add a README link when implementation tracking begins.
- **At milestones** run `npm run verify`, `npm run pack:check` and `npm run mcp:check`. Exercise [the crowd example](../examples/three-crowd/main.ts) from an installed tarball. Load a previously saved project, link and resident recipe. Confirm renderer-free imports still work without the DOM.
- **For GLB** extend [pack.test.ts](../tests/pack.test.ts) beyond the synthetic model. Load actual near, middle and far characters and creatures through `src/dev/readModel.ts`. Verify joint order, inverse binds, normalized weights, valid animation targets, clip duration, expected morph names, texture channels, extras and bounds. Compare deformed landmarks at 0, 0.25, 0.5 and 0.75 phase. Require plain export to load without compression decoders. Document requirements for packed variants.
- **For visual approval** compare randomized before/after pairs at equal framing and exposure. Score identity, anatomy, clothing contact, material readability, movement and lighting from 1 to 5. A 1 is visibly broken, 3 is plausible with obvious artifacts, 5 holds up during close motion. Use at least three independent reviewers. Target median ≥4 per category, no critical clipping and no category worse than baseline. Record dissents. Review video in addition to stills.
- **Rollout** keep the previous generator revision available for old projects. Enable changes in the Lab first, then the package example, then downstream integration. Revert the affected row or switch off the new profile if a gate fails. Invalidate changed caches by revision. Refresh thumbnails and update [library costs and limitations](library.md) only after acceptance. No automatic release or deployment is part of this plan.

| Commit | Row | Fixture / device | Before → after | Evidence link | Result / next action |
| --- | --- | --- | --- | --- | --- |
| d539eaa | Audit | 74 recipes, Node 24.24.0 | 222 valid meshes, 11 sampled bounds exceeded | Reproduction below | CPU baseline only. Start P0.1 and P0.2. |
| after 822abc1 | P0.1 | 74 of the audit, 36 of every race, age and sex, 13 awkward ones; Node | All sound at 3 levels, within budget; the same recipe gives equal arrays | `tests/audit.test.ts`, `config/quality-tests.yaml` | Open: clay, unlit, roughness, normal and silhouette sheets, locked views, results with their metadata. Device traces **unmeasured**. |
| after 822abc1 | P0.2 | 9 trades and 11 creatures in every clip; wyvern, drake and guard swept past the edges; plaza of 128 for 12 s, Chrome 159, Intel gen-12lp, WebGPU | Fixed 1.4 m ball loses visible bodies in the sweep → none lost; `copies + 1` drawn; every frame adds up; close bodies on the crowd's phase | `tests/crowdTruth.test.ts`, `tests/closeups.test.ts`, `npm run lab:check` | Open: a screen-size option in the Lab, a sweep with a real picture for reference. |
| after 822abc1 | P0.3 | 100 edits with pictures pending; export stopped at Building, Baking, Writing, Numbers and Checking; the same browser | Export opened after three builds on the page → in 13–42 ms with none; another colour orders no build; one file, only when wanted | `tests/builder.test.ts`, `tests/export.test.ts`, `npm run lab:check` | Open: encoding the pictures still runs on the page; timing limits on named devices **unmeasured**. |
| after 822abc1 | P0.3 | The same browser | Frames drawn while pictures or an atlas were compiled went to that target → every frame goes to the stage, no GPU errors | `src/library/three/renderState.ts`, `npm run lab:check` | Was in d539eaa as well. |

## Reproduce the CPU audit

Run from the root of the reviewed checkout with Node 24.24.0 and the tracked generated configuration. The inline loader handles extensionless TypeScript imports and JSON in this source tree. No renderer or installed dependency is required. The output is a JSON array with one record per recipe and level. Group by `group` and `level`, sort each measure independently and select 1-based rank `ceil(p × count)`. For the culling check count far rows where `radius > 1.4`. The sweep samples the current solver, without springs or camera movement.

```bash
node --input-type=module <<'AUDIT'
import { registerHooks, stripTypeScriptTypes } from 'node:module'
import { readFileSync } from 'node:fs'

registerHooks({
  resolve(s, context, next) {
    return next(s.startsWith('.') && !/\.(ts|json)$/.test(s) ? s + '.ts' : s, context)
  },
  load(url, context, next) {
    if (!/\.(ts|json)$/.test(url)) return next(url, context)
    const raw = readFileSync(new URL(url), 'utf8')
    const source = url.endsWith('.ts')
      ? stripTypeScriptTypes(raw, { mode: 'transform' })
      : 'export default ' + raw
    return { format: 'module', source, shortCircuit: true }
  }
})

const lib = path => import('./src/library/' + path + '.ts')
const { resolveBeing, skeletonOf, buildMesh, moverOf } = await lib('Being')
const { NPC_PRESETS, presetRecipe } = await lib('presets')
const { CREATURE_KINDS } = await lib('creatures/catalog')
const { checkRig, bendMesh } = await lib('rig/checkRig')
const { packAtlas } = await lib('three/atlas')
const { placeBones } = await lib('motion/skin')
const { WALK } = await lib('motion/gait')
const rows = []
const groups = { trade: NPC_PRESETS.map(p => p.id), creature: CREATURE_KINDS }
for (const [group, ids] of Object.entries(groups)) {
  for (const id of ids) {
    const dna = resolveBeing(group === 'trade'
      ? presetRecipe(id, 'audit-' + id)
      : { kind: id, creatureId: 'audit-' + id })
    const { joints, rig } = skeletonOf(dna)
    const mover = moverOf(dna)
    for (const level of ['near', 'middle', 'far']) {
      const m = buildMesh(dna, level)
      const row = { group, id, level, triangles: m.index.length / 3,
        bytes: Object.values(m).reduce((n, a) => n + (a.byteLength ?? 0), 0),
        issues: checkRig(m, joints, rig), charts: m.charts.length,
        pxPerMetre: packAtlas(m.charts, 2048).scale }
      rows.push(row)
      if (level !== 'far') continue
      row.radius = 0
      for (const clip of mover.clips) for (let j = 0; j < 8; j++) {
        const pose = mover.at({ clip, phase: j / 8, time: 0 })
        const p = bendMesh(m, joints, rig, pose)
        for (let i = 0; i < p.length; i += 3) {
          const r = Math.hypot(p[i], p[i+1] - 1, p[i+2])
          if (r > row.radius) Object.assign(row, { radius: r, clip, phase: j / 8 })
        }
      }
      if (group !== 'trade') continue
      const z = [], rate = mover.stepRate('walk', mover.pace)
      for (let phase = 0.1; phase < WALK.stance - 0.06; phase += 0.02) {
        const pose = mover.at({ clip: 'walk', phase, time: 0 })
        const toe = placeBones(joints, pose, rig)[rig.index('LeftToeBase')]
        z.push(toe.at[2] + phase / rate * mover.pace)
      }
      row.toeMm = (Math.max(...z) - Math.min(...z)) * 1000
    }
  }
}
console.log(JSON.stringify(rows, null, 2))
AUDIT
```
