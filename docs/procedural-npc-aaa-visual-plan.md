# Procedural NPCs with AAA visual quality

**Detailed procedural NPCs** are available under Person → Who → Detailed generator or with `revision: 2`. Revision 1 remains the default pending [final visual QA](procedural-npc-visual-qa.md). The V0–V5 checkboxes track acceptance evidence.

**Proposed implementation plan · 27 December 2026**

Reviewed [main at 52f79da](https://github.com/danielsobrado/drusniel-npcs/tree/52f79da1154b3371e34fc9c1baaf1b413855cc58). This is the visual implementation companion to the [quality roadmap](npc-quality-roadmap.md), especially P1.1–P1.4 and P2.1. Use that document for the wider editor, performance and release work. The measurements below are CPU geometry checks. All visual improvements and acceptance targets are pending.

## What the player should see

**Aim for grounded, stylized fantasy.** Keep Drusniel's strong proportions, distinctive ears, tusks and skin palettes. Give the figures the weight of people who live and work in their clothes. Keep all geometry, patterns, textures, hair and motion generated in code from recipes and YAML. No downloaded meshes, painted masks, scanned skin, fixed hero models or per-ID corrections.

Start with one continuous scene. Approach a smith across the market. From the other side of the square you can pick out the heavy apron and the way the smith stands over the work. At arm's length you see a repair where the leather bends, a thumb wrapped around a polished shaft and a cuff darkened by soot. The hammer lands. The smith looks up before turning, finishes an exhale, then speaks. A guard turns to listen. The helmet stays rigid as the eyebrows rise. Walk away and recognize both from behind.

| View | What must carry the image | How to judge it |
| --- | --- | --- |
| Street, 12–30 m | Shape of head, shoulder line, hem, load and gait | Hide props, remove colour and review moving silhouettes at game scale. |
| Encounter, 3–8 m | Weight over a planted foot, sleeves bending, hands gripping, layers casting contact shade | Orbit under a low side light. Look behind the shield and under the arm. |
| Conversation, 0.7–2 m | Bone structure, lid contact, focus, lip closure, skin and hair response | Watch a silent exchange, then a speaking profile in neutral daylight. |
| Crowd to picture | Same height, outfit masses, stance, palette and direction | Cross every transition both ways, including a slow retreat across 45 m. |

These distances describe review shots. Keep runtime switching under [quality.yaml](../config/quality.yaml). Use the same character across shots.

## What needs to change first

The [six guards](images/races.jpg) already have different proportions. The broad smooth fronts, straight lower edges, round shields and repeated arm positions make their equipment look issued in one size. The [Lab portrait and outfit](images/lab.jpg) show how much of the screen a plain torso can occupy. In the [plaza](images/plaza.jpg) the repeated upright poses and similar lengths matter more than individual stitches. These are observations from the checked-in images. Capture a fresh control before judging changes.

### New measurements on the reviewed commit

I built the 63 near trade fixtures from [fixtures.ts](../tests/fixtures.ts) using the renderer-free generator in Node 24.24.0. Each preset has one fixed seed. This sample does not estimate the frequency of defects in every town.

| CPU check | Result | Design consequence |
| --- | --- | --- |
| Total triangles per person | Median 47,424 · p95 56,862 · maximum 57,884 | Only 638 triangles separate the measured p95 from the existing p95 limit. Reallocate geometry first. |
| First skin grid of the head | 11,928 triangles in every fixture, about 25% of the median total | The current 84 × 72 grid is already dense. Give the mouth, lids and nostrils better topology and redistribute the back of the skull. |
| Left globe centre to its bone pivot before asymmetry | Median 1.88 mm · p95 2.90 mm · maximum 3.81 mm on `audit-matron` | [Frame](../src/library/rig/Frame.ts) fixes the pivot while [buildHead](../src/library/body/buildHead.ts) places eyes from the generated face. This measurement describes the rest pose. Screen impact needs a render. |
| Full `surprised` morph on ordinary metal helmets | All six helmet fixtures move 40–44 of 935 helmet vertices each. Largest displacement 3.96 mm on `audit-depth-warden` | [faceField](../src/library/body/faceField.ts) uses spatial proximity. Separate rigid parts from facial tissue before increasing expression range. |

**Reproduce on the pinned commit.** In a temporary Vitest probe iterate `TRADES`, resolve each normalized recipe with `resolveBeing`, narrow to a person and call `buildNpcMesh(dna, 'near')`. Count indices below `mesh.charts[0].count` and divide by three. Use nearest-rank percentiles. For the eye, make a near `Figure`, read `x = eyeX`, `y = eyeY`, `r = eyeRadius` from `head.marks` and measure the distance from `head.world([x, y, head.before(x, y)[2] - 0.76*r])` to `jointOf(frame, 'LeftEye')` in metres × 1,000.

For `dna.wear.head === 'helmet'`, build headwear and held gear separately on fresh near figures to get vertex counts H and G. In the [assembled mesh](../src/library/NpcMesh.ts) of V vertices the helmet occupies `[V-G-H, V-G)`. Verify its zones against the standalone headwear. Call `moodShift(dna, mesh, 'surprised')` on the **assembled** mesh, filter its sparse vertex IDs to that interval and take the maximum length of the corresponding position deltas × 1,000. Replace this order-dependent diagnostic with tagged ranges in the permanent tests.

## Implementation review · 28 December 2026

Reviewed the four implementation commits through `9ff63c2` against V0–V5. The [review follow-up](procedural-npc-visual-qa.md#review-follow-up--28-december-2026) lists checks to run on the next visual build. Keep the delivery boxes open until evidence is attached.

| Area | Corrections and additions | Remaining evidence |
| --- | --- | --- |
| V0 | Matched recipe preflight, shared pose clocks, explicit stress metadata and inverse sky ramps | Matched native captures |
| V1 | Upper and lower lid convergence, folded lining and local triangle normals | Eyeball clearance and facial recognition |
| V2 | Ear clearance, grouped root shading, filtered patterns and separate glow export | Backlight trial, swatches and glTF viewer comparison |
| V3 | Panel depth sampling, split vents, culture-specific construction and lock conflict feedback | Post-skin measurements for stress poses and lore review |
| V4 | Independent timing and carriage, thumb fitting, stance pivot handoff, braid and carried load response | Contact traces, extreme proportions and continuous encounter |
| V5 | Time-aware crowd and export sampling, corrective tracks, bind translation and unsupported prayer pose fallback | Device profiles, packed parity, blind review and rollback |

## Delivery sequence

Each row is a separately reviewable change. Keep the current generator selectable until the new version passes. Record the commit and evidence beside each completed item.

| Status | Step | Deliverable | Required evidence |
| --- | --- | --- | --- |
| [ ] | V0 | Reproducible comparison and geometry ownership | Locked control sheets, test reproducing the two alignment defects |
| [ ] | V1 | Stable eyes, rigid gear and expressive portrait | Blink and speech reel, rigid-part report, identity test |
| [ ] | V2 | Hair, skin and material response | Both profiles under moving light, shaded and unlit swatches |
| [ ] | V3 | Body, clothing and cultural silhouettes | Six guards, three smiths, same person in four trades, fit report |
| [ ] | V4 | Physical action and attention | Continuous encounter, contact traces, synchronized rig and GLB replay |
| [ ] | V5 | Full population, LOD, export and release | Held-out review, crowd replay, device results and rollback evidence |

Complete V0 and the two V1 alignment fixes first. Then take the smith and guard through V1–V4 before expanding the content. Reuse the existing fixtures, build queue, parts cache, crowd bounds, close-up handling and Lab A/B controls. Check the current implementation before applying older roadmap tasks.

## V0 · Make changes comparable

- Use `audit-smith` and `audit-border-pikeman` as the working pair. Use `audit-matron` and `audit-depth-warden` as regression fixtures. Reserve `audit-salvage-ironsmith`, `audit-ice-pilot`, `audit-deep-warden` and `audit-grove-warden` for transfer checks. No generator code may branch on these IDs.
- Extend [photograph.ts](../src/dev/photograph.ts) and [MCP photography](mcp.md) with a capture manifest. Store normalized recipe, generator revision, actual camera transform, lens, resolution, device pixel ratio, light rig, exposure, pose time, phase, expression weights, backend and LOD. Pause adaptation, deterministic gaze and spring state at the same sample on both sides. Replay without refitting each candidate to its new bounds.
- Save silhouette, clay, unlit colour, roughness, normals and final frames. Use one neutral studio rig with broad highlights, cool overcast, low warm sun and an interior doorway with cool fill. Generate sky, ground bounce and reflection environment procedurally. Include a plain game scene outside the Lab. Lock exposure per scene. Keep the current lighting as an additional control so an improved rig cannot conceal unchanged shapes.
- Add a role to each chart emitted by [MeshDraft](../src/library/body/MeshDraft.ts). Start with face skin, lip, lid, eyeball, brow, beard root, scalp hair, teeth, tusk, rigid headwear, flexible headwear, body, garment and tool. Use existing contiguous chart ranges. Keep role separate from material zone. A tusk currently shares `eye` material. A shield face currently uses `main`, also used for cloth.
- Keep numerical art controls in [races.yaml](../config/races.yaml), [wardrobe.yaml](../config/wardrobe.yaml) and a new `config/appearance.yaml` for shared profiles. Extend [config generation](../scripts/generate-config.mjs) and validation. Put capture seeds and gates in [quality-tests.yaml](../config/quality-tests.yaml). Reject unknown references, invalid units and inverted ranges. Keep test data out of the package.

Quick reference sheet with the current tools, after installing the dependencies in [docs/mcp.md](mcp.md). Use the manifest above for acceptance.

```bash
npm run shoot -- control.jpg '{"subjects":[{"preset":"smith","npcId":"audit-smith"},{"preset":"border-pikeman","npcId":"audit-border-pikeman"}],"views":["face","faceSide","threeQuarter","hands"],"width":512,"height":640}'
```

## V1 · Make the face work in motion

### Fix ownership and pivots

1. Create a pure `resolveHeadLandmarks` helper. Build the body frame first, derive the skull from [HeadShape](../src/library/body/HeadShape.ts), then compute each socket, centre, radius, eyelid corners, mouth corners and jaw hinge once. Evaluate permanent asymmetry on these anchors before fitting the globes. Apply a rigid centre shift to each globe. Keep the sphere round. Use the same result to replace eye and lid pivots in a derived humanoid frame without creating a dependency from the base frame to the head.
2. Route `Figure`, `buildNpcRest`, [skeletonOf](../src/library/Being.ts), expression generation and any independent rig consumers through the same result. Preserve bone indices and the 55/25/21 palettes. Compare the rest offsets, inverse binds and the live and exported pivots. Middle and far collapse eye motion into Head. Keep their neutral gaze aligned.
3. Give `shapeFace` and `moodShift` separate allowlists. Permanent asymmetry affects tissue and fitted anchors. Dynamic expressions affect only soft regions. Bind hair roots to the appropriate skin, upper teeth to Head, lower teeth and tusks to Jaw. Keep eyes, patches, helmet, tools and tooth surfaces out of tissue displacement. Fit rigid parts to the finished head. Preserve the public positions-and-normals call for legacy inputs, and require role metadata on newly generated meshes in [FaceLayer](../src/library/three/FaceLayer.ts) and [GLB export](../src/library/three/exportNpc.ts).
4. Test all named moods at 0, 0.5 and 1, plus speech with blinks and extreme gaze. Require zero expression deltas on rigid pieces in their local space, centre-to-pivot error ≤0.1 mm, and globe centre drift ≤0.1 mm under rotation relative to Head. Check the same constraints after uncompressed export. A moving helmet following the head is correct.

### Give each person a distinct profile

Keep the distance-field skull. Change the planes that catch light around the temples, orbit, cheekbone, nose bridge, muzzle and jaw. Break the coupling of eye size to spacing. Distinguish a long narrow face with a strong bridge from a compact face with forward cheeks even when both share one palette, age and hairstyle.

- In [resolveNpc.ts](../src/library/resolveNpc.ts) derive independent signed factors for length, breadth, projection and soft tissue from named streams. Use `value = clamp(centre + range * (dot(weights, factors) + residual), min, max)`. Start with factors in [−1, 1], absolute weights summing to ≤0.8 per row and residual in [−0.2, 0.2]. Example starting weights in the order above follow. Review distributions across seeds before freezing them.

| Feature | Length | Breadth | Projection | Soft tissue |
| --- | ---: | ---: | ---: | ---: |
| Chin projection | 0.20 | 0 | 0.50 | −0.10 |
| Jaw width | −0.10 | 0.55 | 0 | 0.15 |
| Cheek fullness | 0 | 0.20 | 0.10 | 0.50 |
| Nose bridge | 0.25 | −0.05 | 0.45 | 0 |
| Eye spacing | 0 | 0.40 | 0 | 0 |

- Use race-relative life stage for brow pad, cheek volume, lip thickness, hairline and neck changes. Keep scars, broken tusks and one-sided marks stable. Preserve zero-feature defaults such as absent tusks. Apply explicit overrides last and adjust surrounding unconstrained anatomy to fit. Diagnose impossible combinations in the editor without silently overwriting locks.
- Redistribute grid samples using rest curvature and distance to landmarks. Remove redundant rings under the hair and on smooth skull areas only after checking the bald version. Keep tessellation fixed for the entire animation. Replace a rectangular region of face cells with joined lip loops. Stitch the outer ring to the retained boundary in consistent winding. Preserve normals across smooth seams and split them inside the mouth. The old skin must never span the opening.
- Give upper and lower lips separate rolls, a narrow wet inner edge, a dark lining, simple tooth arcs and a tongue wedge visible only in open poses. Add nostril wings and recessed openings under the tip. Use a smaller closed-mouth representation at middle distance. Keep chin and nose projection at far.
- Sample both lid margins over the same globe. For each column design a shared closure curve and project both edges onto the globe plus rim thickness. Use the existing upper-lid joint for the broad arc and generate a corrective morph for the residual gap and lower-lid rise. Compute the correction in pre-skin space so the lid joint acts once. Taper motion into the corners and socket. Measure residual gaps at 16 positions per eye. Target ≤0.2 mm at full closure with no visible iris, exposed seam or lid cutting through the eye.
- Separate mood, speech and blink. Keep existing named moods. Normalize competing round and wide weights by `max(1, round + wide)`. Take the largest jaw request, apply lip seal last and limit opening while sealed. Recompute normals on changed triangles and their shared boundary. Supply optional timed mouth cues for closed, open, rounded, spread and lower-lip contact. Preserve current speech fallback. Document which jaw and lid transforms accompany exported morphs.

**Review** a neutral face turning to profile, looking down, blinking, speaking, smiling and returning to rest. Include patches, facial hair and tusks. Reject visible teeth at relaxed closure, eyes moving with brows, sliding scars or a different-looking person after a trade change.

## V2 · Hair, skin and material response

### Groom from growth direction

Extend [hair.ts](../src/library/body/hair.ts), [Lock.ts](../src/library/body/Lock.ts) and [hairline.ts](../src/library/body/hairline.ts). Define scalp regions for crown, part, temples, fringe and nape. Generate a fixed master set of guide curves in head space. At each root project the chosen flow vector onto the tangent plane with `normalize(flow - n * dot(flow,n))`. Fall back to the previous tangent at a singularity. Follow the skull for the rooted section, blend into gravity and curl along the length, then resolve ear, collar and hat clearance.

Build an opaque base mass, large overlapping tapered locks and sparse split ends along the visible outline. Vary width, bend and spacing by correlated groups. Leave deliberate quiet areas. Place greying in connected regions at temples and beard roots. Anchor the moustache above the lip and leave clearance for speech. Compress or redirect locks under [headwear](../src/library/clothes/headwear.ts) using its actual interior. Preserve guide IDs across levels. Merge children into their parent mass and keep the part, braid, recession and beard outline. Avoid a random resample when the number of locks changes.

### Make material response depend on construction

Keep one shared [surface graph](../src/library/three/surface.ts) for live shading and [texture baking](../src/library/three/bakeTextures.ts). Retain the existing 21-texel look row. Introduce a compact normalized four-byte vertex attribute only where the shader needs new semantics. Use one byte for surface class and three for class-specific masks. Keep a constant class on each triangle. Define the layout once and test worker transfer, cache byte accounting, crowd geometry, WebGL, WebGPU and bake. Supply a neutral default for creatures and legacy geometry.

| Surface | Generated controls | Visual test |
| --- | --- | --- |
| Skin | Anatomical warmth, oil and fold masks. Keep broad variation in head space. Use smaller roughness at nose and lower lip, softer cheeks and restrained pore relief. Fade expression creases at rest. | A slow light sweep shows the cheek plane and lip roll. Dark elves retain blue-grey skin in shade. No freckles crossing the eye. |
| Eyes | Iris fibres in radial coordinates, darker limbal ring, softened sclera near lids and smooth corneal highlight driven by the environment. Keep blind eyes and tusks separate. | Rotate light, then gaze. Highlight moves independently of pigment. No white dot in base colour. |
| Hair | Orient UVs along guide length. Vary root value and grouped greys. Test a broad directional highlight against the current rough fallback. | No sparkling tips, dark helmet-like hairline or abrupt highlight flip during turns. |
| Linen and wool | Align weave to cut panels. Distinguish thin creases from broad compression. Mask fuzz, seam relief and dye fade by exposure. | Materials remain distinct in grey under identical light. No crawling checks during a dolly. |
| Leather and wood | Derive polish from hand and strap contact, dry cracking from flex lines, grain from board or handle axis. | The grip is smoother than the shaft. A wooden shield keeps painted wood response even when using a uniform dye. |
| Mail and plate | Use link relief for mail, rolled rims and directional abrasion for plate. Split bare metal from dielectric grime. | Mail settles to a stable midtone at distance. Plate reflects broad light without glitter. |

Measure the pixel footprint from derivatives of metric UVs. For feature period P and footprint F in the same units, use `smoothstep(1.5, 3.0, P / max(F, epsilon))` as resolved weight. Fade relief toward zero, colour toward the pattern mean and roughness toward a prefiltered swatch. Use explicit inverse ramps for descending shader edges. Check a slow zoom with constant exposure. Keep cavity shade local to contacts, avoid counting the same shadow in vertex colour and lighting, and keep scene light out of albedo.

After these pass, trial a subtle thickness-driven warm diffuse response on backlit ears and nostrils, masked by actual incident light. Keep it only if reviewers prefer the effect under backlight and it stays dark in shadow. Document the portable GLB fallback. Defer translucent hair layers, per-person render passes and full screen-space skin diffusion.

## V3 · Give every outfit a cut, a load and a history

### Build the body and its layers together

1. Extend [Torso](../src/library/body/Torso.ts), [limbs](../src/library/body/limbs.ts) and [hands](../src/library/body/hands.ts) with section landmarks. Separate rib cage from pelvis, give the shoulder a sloped clavicle and deltoid cap, taper the forearm off-centre, and distinguish the heel, ankle, instep and toe box. Shape the thumb web, palm heel and knuckle arc before adding nails. Review unarmoured clay poses at the body extremes.
2. Turn [Cover](../src/library/clothes/Cover.ts) into a reusable support sampler returning point, normal, panel tangent, thickness and weights. Resolve body → base layer → outer panel → fastening → attached load. In [outer.ts](../src/library/clothes/outer.ts) the belt and tabard currently sample the same underlying cover. Define whether a belt holds a panel down or passes beneath it. Sample the actual outermost support at each segment. Use one order for straps, buckles, pouches and contact shade.
3. For each panel define anchors at seams, shoulder suspension, waist restraint, load and free hem. Draw the rest cut in metric panel coordinates. Shape the hem with unequal front and back length, side vents and a small seeded bias from the load. Give visible edges a return lip. Carry trim along the final edge by arc length. Add proper openings at cuffs and collars, seam allowances and a closure that explains how the garment goes on.
4. Replace the repeated angular waves in `Cover.fold` on new cuts with short fold paths starting at restraints. Let s be distance along a path and d signed cross-distance. Start with `ridge = A * exp(-(d/w)^2) * sin(pi * clamp(s/L,0,1))` on a path of length L. Subtract half-strength ridges centred at ±1.5w for the valleys. Scale A by available slack and damp near rigid fasteners. Use long shallow paths below a belt, short fans inside a bent elbow and broad bends in stiff leather. Keep silhouette folds in geometry, finer creases in relief. Avoid uncorrelated vertex noise.
5. For candidate point p over support q with unit normal n enforce `p += n * max(0, minimumGap - dot(p-q,n))`. Recheck adjacent supports and edge samples after skinning. Use bend-driven corrections only where weights and rest clearance fail. Keep the four strongest merged bone influences. Prefer a simpler valid cut when a combination cannot fit. Record the failed pair and preserve original overrides for undo.

### Resolve visual language from context

Extend existing wardrobe data with shared cut, fastening, border and wear profiles. Resolve profession for function, culture for construction, climate for coverage, wealth for material and finish, then personal preference and explicit locks. Because `NpcDna` currently lacks the full recipe context, resolve compact profile IDs in [resolveNpc](../src/library/resolveNpc.ts) before the worker builds geometry. Validate conflicts after overrides. Keep the following as proposed art direction, subject to lore review.

| Study | Shape visible across the square | Evidence visible up close |
| --- | --- | --- |
| Lumeshire border pikeman | Split tabard, sloped shoulders, shield carried slightly forward | Reinforced vent, repaired binding and strap compression |
| Stonehold gate warden | Deep overlapping plates, short clearance above the thigh, broad boot | Rolled edges, articulated overlap and bright contact tracks |
| Frostgard longhall huscarl | High insulated shoulder line, mantle falling behind shield arm | Matted collar under strap, thick bound edge and compressed cuff |
| Umbrakor depth warden | Narrow layered plate, long cape break, clearance around ears | Cool dark metal, quiet engraving near clasp, worn spear grip |
| Grukmar bog-iron smith | Asymmetric apron and exposed working forearm | Soot above the working hand, heat-darkened patch and riveted repair |
| Elenoria canopy sentinel | Offset hood, clear leading shoulder and high quiver | Directional woven edging and rubbing where the strap changes direction |

Give Zuraldi layered closures for exposed passes, Contia measured piping and reinforced working pockets, and Wyrmreach short wind-resistant outer layers with salt wear. Maintain a shared uniform silhouette within each unit. Vary fit, carried load, repair and stance among members. Keep one dominant value mass, one supporting colour and a small accent near the face or trade cue. Preserve manual dyes.

Generate wear from specific events on the finished surface. Give each event a stable panel ID, local point, direction, radius, strength and type. Accumulate exposure as `1 - product(1 - eventWeight)`. A worn edge can fray, a repeatedly bent seam can split and receive a patch, a touched metal rim can polish. Keep soot, salt, mud, oil and repairs on the relevant surfaces. Leave maintained areas clean. Vary maintenance independently of wealth. Store events in panel coordinates so they survive a pose and LOD change.

**Review** the same person through [withTrade](../src/app/Project.ts) as smith, fisher, trader and guard. Compare six races in one uniform, one race in six cuts and three different smiths in identical light. Check [HARD fixtures](../tests/fixtures.ts) and every stress pose. Flag unintended persistent penetration over 2 mm or gaps over 4 mm at named contacts. Block visible skin breakthrough, detached gear and sealed vents. Exclude only documented construction overlaps.

## V4 · Make movement explain the pose

- **Balance.** Extend [NpcMotion](../src/library/motion/NpcMotion.ts), [clips](../src/library/motion/clips.ts) and [solve](../src/library/motion/solve.ts) with persistent preferred support leg, resting elbow angle, head carriage and tempo drawn from independent streams. Shift the pelvis over the supporting foot and counter-rotate the chest under a shield or pack. Check the estimated centre of mass against the foot support polygon in quiet stance. Use the same traits during transitions. Avoid the same sway with a shifted clock on every actor.
- **Grip and work.** Make [hold.ts](../src/library/rig/hold.ts) and [gear.ts](../src/library/clothes/gear.ts) read the same grip axis, radius, contact points and impact face. Solve wrist position and thumb opposition, then curl each finger until its pads meet the handle. Give the shield a real inner grip and forearm strap. Build a procedural anvil in the Lab. Define the hammer cycle in normalized phase with anticipation at 0–0.28, acceleration to impact at 0.48, rebound to 0.62 and recovery to 1. Match the impact face to the target, then adjust elbow and weight transfer within reach. Reposition the workstation when unreachable.
- **Feet.** Use heel and ball anchors, pin the active contact in world space, roll heel to toe, solve pelvis and knee, then release on lift. Supply an optional ground sampler for slopes and steps. Keep random-access flat poses deterministic. Reset history and [springs](../src/library/motion/springs.ts) on jumps in time or position. Settle cape, braid and hanging tools with different damping and body clearance.
- **Attention.** Use a shared target for partners and a work target for tools. Lead a purposeful turn with the eyes, then head, then shoulders. Start trials with 80 ms and 180 ms delays from the eye movement. Limit head turn during impact. Add short glances away between phrases, listener reactions and breath recovery after effort. Keep blinks independent between neighbours. Use deterministic event times so scrubbing reproduces the performance.
- **Continuity.** Keep one phase clock through close promotion, crowd batching and return. [bakeMotion](../src/library/motion/bakeMotion.ts) samples phase with time held at zero. Put repeatable weight shifts in the phase track. Fade live gaze, breath and interaction corrections on promotion and demotion. Keep unsupported actions on geometry while visible. Compare sampled poses with [animation export](../src/library/three/animation.ts) at the same phase.

**Pass** the parent roadmap's contact tests. Sample 32 phases plus exact impact and stance boundaries at 30, 60 and 120 Hz. Target p95 planted drift ≤10 mm on flat ground and ≤20 mm on a 10° slope, ground penetration ≤5 mm, grip gap ≤5 mm and hammer impact error ≤10 mm. Review at normal speed and quarter speed. Reject synchronized fidgeting, sliding feet, elbow flips, cloth tunnelling and a tool passing through its target.

## V5 · Preserve the result in a game

### Determinism and cost

- Keep recipe schema separate from generator revision. Load unversioned recipes with the legacy generator. Offer explicit preview, upgrade and undo. Preserve the legacy appearance on revision-less links, and assign the new revision only to new or explicitly upgraded recipes after rollout. Carry revision through project save, share link, simulator import, worker messages, GLB extras and package consumers. Keep existing named random draws stable. Key new streams by NPC ID, seed salt, feature and stable part ID. Changing a cuff must never reroll a face.
- Update [shapeKey](../src/library/shapeKey.ts) and [NpcBuilder](../src/library/three/NpcBuilder.ts) for revision, geometry profiles, rig changes and any new placement events. The current key omits cloth, skin and palette. Keep pure tint and roughness edits cheap. Keep the existing cloth and skin fields paint-only as required by [audit.test.ts](../tests/audit.test.ts). Resolve structural repairs into a separate geometry profile and include it in the key. Test a warm edit against a fresh build and verify cache reuse for dye-only changes.
- Preserve one assembled surface per person, shared crowd pipelines and the current near/middle/far generators. Generate landmark and guide decisions before LOD sampling. Retain the major hair outline, hem, carried load, shoulder slope and facial value groups. Collapse tiny buckles, strands, folds and mail into filtered material cues. Repaint picture strips on incompatible appearance changes. Recompute motion bounds for changed silhouettes.
- Use current hard budgets from [quality-tests.yaml](../config/quality-tests.yaml). The stricter checked-in limits take precedence over the earlier roadmap's optional near growth. First reclaim triangles from low-curvature spans, redundant cap grids and proven hidden layers. Fail if a garment reveals a hole in a stress pose.

| Trade sample | Near | Middle | Far |
| --- | ---: | ---: | ---: |
| Triangle p95 ceiling | 57,500 | 14,837 | 4,707 |
| Per-fixture maximum | 58,500 | 15,700 | 5,300 |

### Acceptance record

1. **Repeatability.** Run the 63 trades, 36 race/age/presentation fixtures and 13 difficult combinations. Compare fresh, cached, main-thread and worker output for identical normalized DNA, chart roles, indices, bone maps and positions within 1e-6 m on the same runtime. Smoke-test all 11 creature kinds for regressions in shared rendering, rig and export code.
2. **Visual gain.** Use 24 portraits across all races with hair, colour cues and equipment hidden. Match a side view to one of four same-race, same-age-band front views. Require at least 39 correct in 48 shuffled trials. Separately test four occupations in silhouette with hand props hidden, targeting 36 correct in 48 trials. Run both against the old generator. Record actual counts and confusing pairs.
3. **Blind preference.** Freeze tuning, then generate two fresh IDs per race using `visual-review-<race>-<index>` with indices 0 and 1. Show 12 randomized matched A/B clips to at least five reviewers. Collect a preferred version or tie, the strongest cue and the worst defect. Target ≥75% candidate preference including ties in the denominator, with no race losing a majority. Report results per race and camera distance. Human review remains pending until people have rated the clips.
4. **LOD and performance.** Replay 5.2/6.5 m close transitions and the 13/45/140 m boundaries both ways. Include a crowded six-close limit and an extreme-height pair. Compare forced tiers at identical pose and camera. Flag silhouette jumps over 2 px at 1080p for inspection. Require no lost actor, missing shadow handoff or phase jump over one baked frame. Use the parent P2.2 workloads at 120, 500 and 1,000 people. Target desktop p95 ≤16.7 ms at 120 and ≤33.3 ms at 1,000. Target mobile ≤33.3 ms at 120. Investigate >5% p95 regression or >10% peak memory growth with equal visible counts. Record native RTX 4080, integrated and mobile separately. Missing hardware stays unmeasured.
5. **Export.** Use chart roles to prioritize face and hand texel density in [atlas.ts](../src/library/three/atlas.ts). Keep metric UVs for procedural shading. Compare plain GLB at 2048 against live views, then packed output, including mip bleed, hand and mouth seams, colour conversion, normal direction, emissive areas, blink and jaw ownership. Follow P1.4 for atlas weights and swatch tolerances. Record differences for view-dependent effects. Test WebGPU and forced `/?webgl` in the Lab and the standalone [crowd example](../examples/three-crowd/main.ts).

Run focused checks during development and the full sequence at the release milestone. The current Lab check launches installed Chrome. Record the actual backend it reports.

```bash
npm run generate:config
npm test -- tests/faces.test.ts tests/mesh.test.ts tests/pieces.test.ts tests/motion.test.ts tests/audit.test.ts
npm run verify
npm run lab:check
npm run mcp:check
npm run pack:check
```

For each V0–V5 row attach the revision, reproducible recipes, baseline and candidate sheets or clips, device report, failed cases and remaining work. Store full captures as build artifacts and link a small representative comparison in the repository. Keep the previous generator as default until the acceptance record passes. Roll back by selecting the previous revision and invalidating incompatible caches while retaining saved recipes.

**First implementation commit** — Add the headwear and eye regressions to [faces.test.ts](../tests/faces.test.ts), introduce tagged chart ranges, route rigid pieces out of the expression field and align the eye pivots. Capture the guard raising both brows and the matron turning her eyes before expanding the face generator.
