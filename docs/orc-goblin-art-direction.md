# Orcs and goblins — procedural character plan

**Status** Revision 3 is available for review. Visual acceptance remains open. Baseline [62f3f26](https://github.com/danielsobrado/drusniel-npcs/tree/62f3f26). This extends the [visual plan](procedural-npc-aaa-visual-plan.md). The measurements in the original diagnosis are historical.

## Current implementation

The [clay preview](npc-skyrim-plan.md#grey-heads) covers six anatomies, variation, dental arches, tusk contact, speech, eyelid closure, target tracking and four brow expressions. See that section for reproducible measurements and the pending capture checklist. The preview has no hair or fitted clothing. Its `far` switch omits dental detail and retains the full skin mesh. The two town applications select revision 3 by a configurable list of races. The diagnosis and figures below describe the earlier revision-2 generator.

## Revision 3 review

Select **Person → Who → Anatomical head** in the Lab. This requests revision 3 for the full character. Turn it off for revision 2. Omitted revisions still resolve to 1. Since 2 January 2027 World Builder asks for it for every race; the simulator's dressing still names orcs and goblins. Set `anatomy: []` in the simulator dressing YAML or under World Builder's `libraryPeople` to restore revision 2, then regenerate settings and reload the town.

The body uses the identity and slider offsets in [identity.ts](../src/library/face/identity.ts). The rig, scalp, headwear, eyelids and mouth use the same head dimensions. [Portrait settings](../config/portrait.yaml) control sampling, tapered hair groups and skin relief. The near worker sends expression buffers with the mesh. The crowd levels keep eye, ear and tusk silhouettes, reduce the mouth lining and omit teeth and facial morphs. They retain the existing crowd skeletons. Neither town currently requests the full close-up face for ordinary crowds.

On the 63 trade presets with seed IDs `audit-<preset>` in revision 3, all 189 meshes had finite positions, normals, texture coordinates, weights and traits. Whole-character triangle counts were as follows.

| Level | 95th percentile | Maximum |
| --- | ---: | ---: |
| Near | 55,552 | 56,274 |
| Middle | 13,043 | 13,575 |
| Far | 4,560 | 4,871 |

### TODO for visual acceptance

1. Run `npm ci` and `npm run dev`. Save an orc and goblin recipe with the same ID and salt in revisions 2 and 3. Repeat with young and old adults, both presentations and two contrasting builds. Include a human and dark elf as controls. Save the recipes with the captures.
2. Lock camera, exposure, pose and lighting. Capture front, three quarters, true profile, under the nose and back. Leave room for both ear tips. First hide hair and hats. Then try cropped, swept, wild, bald, short beard, full beard, a helmet and a hood. Reject exposed scalp bands, detached hairs, broken neck seams, tips that pass through cloth, or a beard crossing the mouth.
3. In neutral light and low side light, inspect forehead and cheek creases, the eyelid seam, nostril wings, iris borders and gum colour. Check the same face moving away for shimmer. Compare a torn ear, broken tusk, blind eye and patch with an unmarked recipe. Check that the selected side stays consistent.
4. Scrub talk, idle with gaze, smile, anger, surprise and pain through a blink. Check both lips, teeth and tusks from below. The live rig blends sampled poses and rotates and slides the jaw. It does not solve lip collision every frame. Reject a visible crossing, bright slot, through-hole or detached brow. Check the jaw against the collar during work and combat poses.
5. Export a near GLB with expressions. Reopen it in an independent viewer. Compare the first frame, mid-vowel and loop boundary with the Lab, including the jaw translation track. Look for texture overlap or seams from the projected charts, especially at the folded ear rim, teeth and nostrils. Reimport the saved recipe and confirm revision and seed survive.
6. In both hosts visit a small settlement and a busy one, watch a worker, shopper and guard, and cross each configured distance in both directions. Check ear and nose silhouette, iris stability, identity and picture changes. Repeat after returning to town on WebGPU and WebGL. Record hardware, commit, settings, first build and repeat times, frame-time percentiles, memory and screenshots. Compare with the same seed after rollback.

These checks are pending. Passing geometry tests does not establish visual quality, GPU time or acceptance of the full art plan.

## What should change first

The supplied goblin comparison shows a character with a thin neck, a smooth cap of hair, long blade-like ears, a narrow nose and eyes that appear to turn inward. The second version also shows dark slits beside the nose. Neither version gives a clear impression of the ear bowl or the transition from lower skull to throat. The side panels crop the forward contour. Recapture before diagnosing the profile. The images alone cannot distinguish a gaze error from iris occlusion, or a mesh crack from a normal or shadow artifact.

The other supplied image is a **target for an orc portrait**. It shows a brow heavy enough to cast a shadow, a short nose with visible cartilage, broad planes around the mouth, a projecting jaw, lips that turn around the tusks, and hair with weight and direction. Borrow those construction principles. Give an orc baker a relaxed face and an orc guard the capacity to snarl. Scars, metal, red eyes and anger are individual choices. Never bake them into ancestry.

**First milestone** Show one calm adult of each race, bald, in grey clay, from the front, three quarters and true profile, next to a human. Hide tusks, ears and colour in a second row. If the faces are difficult to tell apart, keep working on skull, eye sockets, nose and jaw. Hold off on adding pores and jewellery.

| Read at a glance | Orc | Goblin |
|---|---|---|
| Head and neck | Broad lower third, heavy jaw corners, short transition into thick neck and trapezius | High rear cranium, taper through the cheeks to a small chin, forward neck with a supported base |
| Eyes | Deep under two fleshy brow masses, small visible opening even at rest | Alert, larger opening, eyelids wrap around the globe, visible upper lid overlaps the iris |
| Nose and mouth | Low bridge, broad flared wings, substantial upper muzzle, lower dental arch ahead of upper | Projecting bridge, hooked or blunt tip, distinct wings, mobile corners, slight or absent underbite |
| Ears | Short, thick, backswept, substantial root | Broad cupped base, rolled rim, bend and taper toward a fine tip, several resting angles |
| Movement | Jaw weight, cheeks rise on a smile, neck compresses on a downward look | Quick eye lead, measured head follow, subtle ear recoil on rapid turns |
| At street distance | Jaw, brow, tusk arc and shoulder mass carry the silhouette | Head carriage, ear plane and nose break carry the silhouette |

## Evidence from the current generator

A CPU-only probe sampled 12 revision-2 heads per race. These are arithmetic means of geometry and landmark proxies, not image measurements or claims about all seeds.

| Race | Head assembly span / face width | Mouth landmark width / face width | Eye radius / half eye spacing | Lower minus upper lip depth in H | Nose minus upper lip depth in H |
|---|---:|---:|---:|---:|---:|
| Human control | 1.1482 | 0.2969 | 0.4884 | +0.0018 | 0.1042 |
| Goblin | 2.6320 | 0.3405 | 0.5332 | +0.0023 | 0.1528 |
| Orc | 1.9028 | 0.3214 | 0.4309 | +0.0022 | 0.0957 |

Reproduce with `normalizeNpcRecipe({race, revision: 2, npcId: 'profile-'+i, sexPresentation: i%2})` for i = 0…11, other fields omitted. Resolve with `resolveNpc`, construct a near `Figure`, call `buildHead` alone. H is `frame.headHeight`. W is the X extent of the first chart in metres. Divide the X span of the entire draft, including ears and any patch, by W. Divide `2 * mouthHalf * H` by W. Divide `eyeRadius` by `eyeX`. For depth use local Z from `head.before(0,y)` at `mouthY - 0.022`, `mouthY + 0.022` and `noseTip[1]`. These sample the underlying field before the separate mouth lining. Also measure the final skinned lip vertices and dental arch in the new version. Their depths can differ.

The current orc has a high jaw setting in [races.yaml](../config/races.yaml), yet the measured lip projection differs from the human by only 0.0004 H. [HeadShape](../src/library/body/HeadShape.ts) uses a common mouth height, muzzle depth and brow ellipsoid. [buildHead](../src/library/body/buildHead.ts) sweeps a narrow ear section, uses a fixed eye-opening formula across races, roots the tusks on the face surface and drops them entirely at far detail. [mouth.ts](../src/library/body/mouth.ts) draws two tooth strips at near detail. Increasing the existing sliders alone will preserve much of this structure.

## Implementation order

### P0 — Make the comparison trustworthy

- Extend [photograph.ts](../src/dev/photograph.ts) and [visual-review.mjs](../scripts/visual-review.mjs) with an orc/goblin group. The existing face view is angled. Add a true zero-yaw portrait, both profiles, a 35-degree portrait and an underside view. Frame the union of posed head, hair, ears, tusks and upper shoulders across each comparison pair. Keep an 8% safe margin per edge and use the same lens, target, distance, exposure, pose time and gaze for both renders. Save the inputs and camera in the manifest.
- Reproduce the supplied goblin if its recipe and capture JSON become available. Otherwise label the closest deterministic fixture as a surrogate. Include both a straight gaze and centred target, same pose with blink and speech disabled. Toggle skin colour, flat clay, normals, depth and wireframe independently. Compare the nose slits under reversed key light, then inspect triangle winding, depth discontinuities, folded rows and duplicate shells. Fix a confirmed sampling or topology fault at its source.
- Freeze a small matrix of adults, older faces, different builds and presentations, including unmarked, broken tusk, torn ear, shaved, hooded and bearded cases. Reserve separate IDs for blind review. Capture current near, middle and far views before changing geometry. Add a repeatable metric probe using the definitions above.

**Exit** No clipped nose or ear tips, no unknown camera mismatch, and evidence separating defects in the mesh, pose and lighting.

### P1 — Establish a shared anatomy model

Add a versioned morphology profile to [appearance.yaml](../config/appearance.yaml), validated during config generation. Keep the existing race defaults intact for saved revisions. Resolve a small set of correlated factors once per identity in [appearance.ts](../src/library/appearance.ts). Use named random streams for skull proportions, orbit, bite, ear cartilage, dentition, groom and markings. Express geometry in H, measure widths against W and use +Z forward. Keep one topology builder with continuous parameters for all races. Supply neutral defaults for unchanged races.

Starting art ranges below are tuning hypotheses for unmodified adults. Review them in clay. Keep manual locks, with diagnostics for mutually impossible combinations. Use a smooth distribution concentrated around the middle, not a uniform draw of every extreme.

| Parameter | Orc | Goblin |
|---|---:|---:|
| Overall ear-tip span / W | 1.30–1.65 | 1.70–2.20 |
| Mouth landmark width / W | 0.41–0.53 | 0.31–0.39 |
| Lower minus upper lip field depth / H | +0.035–0.070 | −0.008–+0.012 |
| Nose projection from upper lip / H | 0.065–0.105 | 0.105–0.155 |
| Jaw width at mouth height / W | 0.80–0.94 | 0.55–0.72 |
| Calm vertical lid gap / globe diameter | 0.23–0.34 | 0.32–0.44 |

1. Extend [landmarks.ts](../src/library/body/landmarks.ts) and `FaceMarks` with bilateral brow ridges, inner and outer eye corners, cheek peaks, nasal wings, mouth corners, dental roots, jaw hinges and ear attachment lines. Derive head geometry, joint pivots, accessories, hair masks and expression centres from the same measurements. Limit stable left/right asymmetry to soft tissue and cartilage. Keep eye axes aligned.
2. Build paired brow arches, a central glabella, orbital rims, cheekbone ridges, jaw angles and chewing muscles from blended fields in [HeadShape.ts](../src/library/body/HeadShape.ts). Couple wider jaw corners to a wider dental arch and thicker masseter. Couple a longer nose to a softer bridge transition and a forward tip. Sweep across the profile to preserve a break between brow and nose and between lip and chin.
3. Give orcs a forward lower jaw, broad chin pad and wide muzzle instead of enlarging the entire skull. Give goblins more volume behind the temples, a definite cheek plane and a narrow jaw with a rounded end. Blend the neck behind the jaw hinge into the skull and distribute neck width into the collar and shoulders. Verify the neck at full head turn, during digging and under hoods.
4. Sample the smooth face with the existing radial grid. A ray returns only its first surface. For undercuts such as nostril interiors, lips and ear cavities, cut a bounded opening and stitch matching edge loops to a local surface patch. Never overlay a second full nose. Use adaptive density around marked curves, winding checks, seam normals and closed dark interiors.

**Exit** Each face reads in the masked clay comparison. Across the fixture set, report median and range, show outliers, and inspect any loss of distinctiveness across ages. Do not select only flattering seeds.

### P2 — Correct gaze, eyelids, nose and ears

- **Eyes.** Fit the globe to the orbital rim and derive the visible opening from two lid splines sharing inner and outer corners. Project the wet rim onto the globe plus a small clearance. Blend the outer lid into the socket. Allow the upper lid to cover the top of the iris at rest. Vary iris size independently of eye size. Tone down bright whites, keep a darker iris rim and use the actual lights for catchlights.
- **Gaze.** For a world target T, transform T and each centre C into head space and rotate the neutral +Z axis toward `normalize(T - C)`. For distant gaze use one parallel direction. Clamp near convergence before either eye hits its inner corner. Apply a shared small saccade to the target, then solve both eyes. Verify by projecting pupil centres into the exposed apertures. Check a distant target and targets at 1, 3 and 10 m. Include patched and blind eyes. A neutral portrait should not look cross-eyed, startled or wall-eyed.
- **Nose.** Build the bridge, tip, paired wings and septum as connected masses. Place the openings on the underside with a rolled rim. A goblin may have a long hooked, straight or bulbous nose. Keep its nostrils below the wings. For an orc, spread the wings laterally and deepen the crease where each meets the muzzle. Retest the slits from P0 at every level.
- **Ears.** Replace the thin tube with a curved triangular cartilage patch. Use a root-to-tip spline and cross-sections through the front bowl and rear shell. Roll the outer rim, fork the inner ridge and thicken the lower attachment. Vary sweep, flare, curl and tip droop independently within the profile. Preserve a clear bowl in three-quarter view and visible thickness edge-on. Rebuild `earBounds` from the actual outer contour, including torn tips. Refit hair and headwear against it.

**Exit** Eyes track a common target, lids meet without visible holes, and ears, nostrils and jaw read under both flat and grazing light. No dark vertical seams or floating eyebrows.

### P3 — Build the bite before the tusks

1. Form the upper and lower dental arches from the landmarks. Sample tooth positions at equal arc lengths, reserve paired sockets for tusks, and fit tooth width to remaining space. Keep upper teeth attached to Head and lower teeth, lower gums and tusks to Jaw. Give the lower lip a continuous rolled edge with local pockets around the tusk roots.
2. Sweep tapered elliptical rings along a cubic curve from the lower gum forward past the lip and then upward and slightly outward. Drive base radius, exposed length, wear, chip and curvature from independent parameters. Use primary tusks as the orc silhouette. Secondary teeth are occasional. Preserve deliberate broken or absent tusks. Allow goblins small lower canines without forcing an orc bite.
3. Evaluate the swept volume against lips, upper teeth, nose, cheeks and beard in rest, widest jaw opening, round/wide speech and smile. First move soft tissue around the socket, then adjust curvature and exposed length within limits. Never detach a root. Record impossible locked combinations. Keep gum contact and gum colour at the base, darker wear near the root and warm ivory toward the tip. Split dental shading from the current eye colour response while keeping one material.
4. Replace visible near tooth strips with individual crowns and narrow spacing. Keep the existing tongue and mouth lining fitted behind them. At middle detail keep the lip break, tusks and simplified teeth. At far detail retain a low-sided tusk silhouette while projected size warrants it. Check the transition into crowd pictures.

**Exit** In a profile sweep the lower jaw carries the teeth and tusks throughout speech. No tooth bar, lip puncture, floating gum, hole into the skull or sudden disappearing tusk.

### P4 — Skin, hair and individual history

- In [detail.ts](../src/library/body/detail.ts), [surface.ts](../src/library/three/surface.ts) and the atlas and GLB bake paths, derive stable masks from the final anatomy. At broad scale separate forehead, cheek, jaw and throat. At medium scale warm the nose, lips and ear cartilage, cool the temples and recess the eye sockets. At fine scale vary roughness and normal response. Let natural greens range through olive, moss, grey-green and muted ochre. Preserve authored palette choices. Check the face without green light.
- Use broad forehead compression folds, a crease under the eye, folds from nose to mouth and fine lip grooves following the underlying volumes. Orient each path by its landmarks. Keep a weak age-dependent rest component. Multiply expression creases by local compression, relax them when skin stretches. Spend geometry on deep folds that change a profile, and use filtered relief on pores. Fade detail below pixel scale to prevent sparkling in motion.
- Replace the uniform scratch with a seeded surface path. A healed scar has a slightly raised or depressed centre, irregular width, soft colour change and less hair growth. Optional rings or staples need paired surface anchors, clearance and correct motion. Keep most civilians unmarked. Do not equate any culture or occupation with injury.
- In [hairline.ts](../src/library/body/hairline.ts), [hair.ts](../src/library/body/hair.ts) and [Lock.ts](../src/library/body/Lock.ts), lay out a scalp flow field from crown, temple and part landmarks. Build large irregular masses first, split into unequal tapered clumps and soften the boundary with sparse short locks. Break the straight fringe and continuous shiny ridges seen on the goblin. Grow beard and sideburn clusters along the jaw, clear the ear rim, mouth and tusk sweep. Reduce fine tips before reducing the mass. Keep distant silhouettes opaque and stable.
- Test variety by mixing features across a cast. For orcs include broad square, long lean and rounded lower faces. For goblins include high-cheeked, long-nosed and compact blunt-nosed faces. Use continuously interpolated factors. Make a civilian, a scholar and a guard from the same ID with locked anatomy. A change of clothes must not move the eyes or change the bite.

### P5 — Motion, distance and integration

- Replace fixed pull centres in [faceField.ts](../src/library/body/faceField.ts) with the new landmarks. Scale the support radius by local width and depth. Route blink, cheek lift, upper lip lift, speech and brow compression through the same deformation rules for preview and export. Recompute affected normals. Keep tusks rigid in jaw space. Support ear recoil with bounded tip-only offsets on near actors, with no change to the shared skeleton.
- Play calm, smile, anger, surprise, pain and continuous speech before evaluating the target snarl. Compare idle, greet, harvest, dig, paired market exchange, strike, block and dodge. Keep planted feet and tool timing unchanged. Tie subtle secondary movement to acceleration, damp it after a stop and reset on teleport. Let occupation and temperament affect posture within race proportions.
- The [crowd](../src/library/three/NpcCrowd.ts) consumes middle and far bodies. The near mesh alone cannot improve the streets. Resolve one set of landmarks before choosing detail. Keep silhouette, ear direction, brow shadow, eye spacing, mouth line and bite on middle. At far collapse ear folds into a cupped wedge, simplify the brow and retain large tusks. Repaint impostors from the updated representation. Use the existing close-actor workflow only where a face is being inspected. Preserve actor ID, palette, time, phase and partner on the switch.
- In World Builder, include the morphology family and bite class in body-sharing decisions before handing out palettes. Respect the body cap and favour a compatible representative over multiplying unique meshes. Verify that a named resident promoted for conversation resembles the crowd version. In the simulator check named and anonymous residents, including changes of work and repeated visits. Never tie identity to a resident's batch position.

## Verification and release

Use the current full-person [triangle limits](../config/quality-tests.yaml). The limits include clothes, hair and equipment.

| Detail | Maximum triangles | p95 triangles | Preserve before adding detail |
|---|---:|---:|---|
| Near | 58,500 | 57,500 | Mouth cavity, moving lids, joined ears, primary teeth and hair boundary |
| Middle | 15,700 | 14,837 | Profile, socket, jaw, nose, tusk and ear silhouettes |
| Far | 5,300 | 4,707 | Recognizable contour and stable colour grouping |

Reclaim space from low-curvature grid runs, hidden scalp and secondary hair first. Keep a single character material and the existing crowd vertex-buffer layout. Measure worker build p50/p95, mesh bytes, motion texture size, draw calls, frame time and memory after revisiting. Compare the same camera path, actors and seed against the baseline. Investigate a repeatable increase above 10% in build p95 or 5% in warm crowd frame time before rollout. These are proposed review thresholds. Only measured results count.

**Focused implementation checks**

1. Add a morphology test for the fixed 36-head probe, explicit extremes, legacy revisions and independent locks. Include finite positions, valid normals, skin weights, orientation around new seams and exact matching of patch boundaries. Keep unrelated faces unchanged.
2. In [closeups.test.ts](../tests/closeups.test.ts) exercise blink closure, eye target projection, lid clearance, mouth closure, tooth attachment and nose seams. Sample 32 phases of speech and jaw motion on extreme bites. Detect intersections after deformation using a spatial index over the local mouth triangles. Exclude intended gum/root overlap only.
3. In [crowdTruth.test.ts](../tests/crowdTruth.test.ts) compare corresponding landmarks across levels. In [export.test.ts](../tests/export.test.ts) verify rigid dental weights, eye pivots, deformation channels and dental colour. Check the package build and generated configuration after changing data types.
4. During iteration run only the affected suites. Run the existing trade budget sweep once before integration. Keep the visual pass separate following [the QA guide](procedural-npc-visual-qa.md).

**Visual approval checklist**

- [ ] Compare old and candidate with identical neutral lighting, no hair, no gear. Repeat with silhouette alone at 128 px head height and in flat clay. Randomize order. Have three reviewers classify 10 unseen heads per race including human controls. Target at least 8 of 10 correct per race by majority with ears, tusks and colour hidden. Record the confusion cases.
- [ ] Assess a mixed cast of different ages and builds in daylight, overcast, side light and warm interior light. Include a calm orc and a conversational goblin. Require no clipped framing, dark nasal seams, involuntary crossed gaze, open eyelid gaps or detached teeth in the fixture set.
- [ ] Watch speech, smiles and turns at normal speed and frame by frame. Check hoods, helmets, eye patches, broken tusks, earrings and beard contact. Compare the same actor in an independent GLB viewer.
- [ ] In both host projects approach and leave a market and guard pair. Check the actual configured distance transitions, including the default 13 m reduction and 45 m picture switch where painting is enabled. Record one small and one busy town, repeated visits, frame times and memory. Inspect WebGPU and WebGL fallback separately.
- [ ] Store the recipe, revision, seed, camera, lighting, animation time, hardware, commit, screenshots and failed cases with the review. No cherry-picked portrait counts as population acceptance.

**Rollout** Introduce generator revision 3 behind an explicit preview selector. Keep omitted revisions and saved revisions 1 and 2 working. Update [NpcRecipe.ts](../src/library/NpcRecipe.ts), [resolveNpc.ts](../src/library/resolveNpc.ts), appearance types, simulator adapter, project and share serialization, worker messages, shape keys, caches, GLB metadata and package verification together. Preserve all old seed streams. Include the version in derived assets and discard stale geometry and pictures on upgrade.

For the two-race preview, pin the same published NPC commit in [Population Simulator](https://github.com/danielsobrado/drusniel-population-simulator) and [World Builder](https://github.com/danielsobrado/drusniel-world-builder). Update named people, strangers, shared body recipes and palettes consistently. Keep an explicit revision-2 rollback for the two races. Leave the other races on their existing generator until individually reviewed.

**First implementation batch** P0–P2 together, plus a simple lower dental arch and provisional tusk envelope to validate the orc profile. Review the paired clay sheets before committing to detailed teeth, groom or skin. The highest-value result is a believable neutral head at both portrait and street distance.
