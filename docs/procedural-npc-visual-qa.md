# Final visual QA for detailed procedural NPCs

**Release status — opt-in, awaiting visual acceptance.** Start in Person → Who → Detailed generator. In a game, pass `revision: 2` on a person recipe before resolving or building it. Omitted revisions use 1. Save both recipes and keep the original ID and seed salt. This selector compares two generators in the current build. Shared fixes such as pivot alignment and the lighting rig affect both. Use a separate checkout of the [pre-implementation tree](https://github.com/danielsobrado/drusniel-npcs/tree/b9da000) for a historical comparison.

## 1. Prepare evidence

Use a clean checkout, Node 24, Chrome or Chromium and a machine with native GPU support. Record Git SHA, OS, CPU, GPU and driver, browser version, viewport, display scale, power mode and actual graphics backend. Check the browser GPU diagnostics for software rendering. Keep captured identities and reviewer answers out of the shipped package.

```sh
git status --short
git rev-parse HEAD
npm ci
npm run check:config
node scripts/visual-review.mjs --check
npm run dev
```

Open the printed URL in a normal browser. Repeat with `/?webgl`. Run the following from the repository root in another terminal. Each command starts its own Lab and writes a timestamped directory under `renders/visual/`. The preflight above validates the projects for 261 sheets without rendering. Run groups separately to isolate failures. Save holdouts until tuning stops.

```sh
node scripts/visual-review.mjs heroes
node scripts/visual-review.mjs passes lights
node scripts/visual-review.mjs wardrobe guards cuts
node scripts/visual-review.mjs strikes levels
node scripts/visual-review.mjs activities
node scripts/visual-review.mjs hard folk trades creatures
node scripts/visual-review.mjs holdout
```

For a specific executable set `NPC_CHROME` to its absolute path. For a fallback run use `NPC_WEBGL=1 node scripts/visual-review.mjs heroes` on POSIX. In PowerShell run `$env:NPC_WEBGL='1'`, then the same Node command, then `Remove-Item Env:NPC_WEBGL`. Check the reported backend on every run. A fallback or software capture cannot establish native WebGPU timing.

Each JPG has a JSON file with the commit, original request, notes and one manifest entry per tile in row order. Check actual project, ID, salt, revision, level, pose time, phase, weights, exposure, field of view, camera, resolution and backend. Match position and target for each view across rows. The first row frames the sheet. If either actor crops, widen both with a shared camera. To replay a sheet, save this as a temporary .mjs in the repository root and pass it the sheet JSON path. Use the same dimensions and lens. A replay uses the current code with stored inputs.

```js
import { readFile, writeFile } from 'node:fs/promises';
import { LabCamera } from './mcp/LabCamera.mjs';
const { shot, manifest } = JSON.parse(await readFile(process.argv[2], 'utf8'));
const cameras = Object.fromEntries(manifest.map(tile => [tile.side, tile.camera]));
const camera = new LabCamera();
try {
  const result = await camera.call('photograph', { ...shot, cameras });
  await writeFile('renders/replay.jpg', Buffer.from(result.image, 'base64'));
  await writeFile('renders/replay.json', JSON.stringify(result.manifest, null, 2));
} finally { await camera.close(); }
```

For a single custom shot, use the following in a POSIX shell. The standalone shooter writes the tile array to the adjacent .jpg.json. Its format differs from the grouped script above.

```sh
npm run shoot -- renders/smith.jpg '{"lock":true,"subjects":[{"preset":"smith","npcId":"audit-smith","set":{"detailed":true,"time":"studio","clip":"hammer","moment":0.48}}],"views":["face","threeQuarter","hands","feet"],"width":512,"height":640}'
```

## 2. Inspect the work at three distances

Review full-screen at 1080p and at normal speed before zooming. Keep the same lens and lighting. Capture live video separately at 60 fps with a timecode. The sheets freeze poses and do not test interpolation or spring settling.

| Stage | Procedure | Block release for |
| --- | --- | --- |
| V0 · Control | Repeat one sheet twice. Check the manifest first. Compare silhouettes and clay before looking at colour. Rotate the key across each side. | Camera or pose drift, missing parts, mismatched lighting, compilation errors, a blank tile or an unexpected revision |
| V1 · Portrait, 0.6–1.5 m | Use smith, border pikeman, matron and depth warden. Orbit front to profile, look down and up, blink twice, talk, smile, frown, return to calm. Repeat with patch, beard, tusks and helmet. | Visible eye at full blink, teeth at rest, mouth corner tears, moving rigid gear, doubled jaw or lid motion, skin sliding across scars |
| V2 · Materials | Compare shaded, clay, colour, roughness, normals and silhouette. Examine studio highlights, overcast, sunset and doorway. Rotate under backlight and inspect temples, part, iris, cloth, leather, shield and grip. | Glitter, obvious scalp gaps, regular comb stripes, waxy skin, dark eye sockets hiding gaze, painted light, metal reading as wood, floating hair |
| V3 · Clothing, 3–8 m | Inspect one smith in four trades, six guards, all nine cultural cuts and all HARD cases. Use the Lab stress poses, especially crouch, reaching, twist and stride. Inspect both sides of each attachment. | Exposed body through fabric, disconnected belt or strap, floating patch, locked hem, persistent penetration over 2 mm or named contact gap over 4 mm |
| V4 · Motion | Record a walk into a conversation, a turn, a guard pose and three hammer cycles. Use side, hand and foot cameras. Inspect frame by frame at each contact. | Sliding planted foot, flipped knees, palm passing through a shaft, tool missing its surface, snapping gaze, resumed pose jumping, or duplicated crowd motion |
| V5 · Street, 12–30 m and beyond | Compare forced levels, then cross actual thresholds during motion. Repeat on a short and tall pair. Walk behind them into shadow. | Lost load or actor, broken shadow handoff, missing material, a phase change over one baked frame, sustained silhouette or colour pop |

The diagnostic passes replace the selected mesh material only. Surroundings and the workstation remain shaded. Use the colour and normal JPGs for visual inspection. Use raw texture or framebuffer data for numerical comparisons.

## 3. Measure contacts and facial motion

- For each eye sample 16 corresponding points across the posed upper and lower margins. Transform by bone matrices once. At full closure record the largest distance in millimetres. Limit it to 0.2 mm and check for visible iris. Compare the exported blink corrective with the lid rotation. The morph supplies the residual displacement. Applying a second full rotation doubles the motion.
- On a newly created detailed NpcObject, call play with a talk clip and optional speech cues, then update by 1/60 s per frame. Use consecutive 0.3 s intervals with shapes closed, open, round, wide, contact and closed. Cue start and end use the object's elapsed seconds. Repeat without cues. Check that the closed cue seals the mouth under an active mood. Check round plus wide weight stays at or below one.
- Record tool face centre and normal versus the anvil top at phases 0, 0.28, 0.48, 0.62 and 1, plus the two frames on either side of impact. Use the world transform of the actual mesh for an independent measurement. Compare with hammerContact(dna, phase). Check the shield grip from inside. Finger fitting approximates handles with cylinders. Pay particular attention to thumb opposition and tapered or curved shafts.
- For terrain, pass ground with origin in world metres, yaw in radians, sample(x,z) returning height and an upward unit normal or null, and one new FootContacts instance per actor. Update the origin and yaw each frame. Reset contacts on teleport, scene change or seek. Replay level terrain, 10° uphill and downhill, a 0.10 m step, a missing sample and an unreachable 0.20 m step. Plot world heel and ball positions during stance. Check for sudden drift, knee flips and floating swing feet. Omit history for deterministic random access.
- Log the two surfaces, signed separation, duration, action and first failing frame for every fit issue. Exclude intentional construction overlaps only when documented. Correct the shared generator and rerun the failing family with fresh IDs.

## 4. Check population, performance and export

1. Across 63 trades, 36 age and presentation combinations and 13 difficult cases, compare cold build, cached rebuild, worker and direct output. Compare DNA, chart roles, indices and bone maps exactly and positions within 1e-6 m on the same runtime. Repaint dyes and verify unchanged geometry. Change revision, equipment and cut and check for stale detail masks. Exercise all eleven creatures through shared rendering and export.
2. Open Plaza after choosing the revision in Person. Run 120, 500 and 1,000 people with 8 animals, 14 looks and the same seed. For each device and backend record cold start separately. Warm up 30 s, then replay the same 60 s route three times at fixed resolution and scale. Log visible counts, draw calls, frame p50/p95/worst, peak memory and compilation stalls. Include native RTX 4080, integrated graphics and Android. Attach raw timings and report missing devices as unmeasured.
3. Approach and retreat across 140, 45, 13, 6.5 and 5.2 m. Bring seven actors close to exercise the six-close cap. Check promotion and demotion, baked pictures, cloak settling and phases. Flag silhouette jumps above 2 px at 1080p. Desktop p95 targets are 16.7 ms at 120 and 33.3 ms at 1,000. Mobile target is 33.3 ms at 120. Investigate p95 regressions above 5% or peak memory growth above 10% at matching counts.
4. Export an unpacked 2048 GLB and a packed version for both leads and a creature. Reimport in an independent viewer. Compare near and middle under matched light. Inspect atlas bleed at mip boundaries, mirrored normals, hand, lip and ear seams, emissive areas, target names, recipe extras, clip duration and hammer impact. Test moodBones and jaw ownership separately from the blink corrective. Record any missing live-only effects.
5. For the standalone consumer, build the library at the root, install in examples/three-crowd and run its build and dev scripts. Compare the plain URL with `/?detailed` and `/?detailed&webgl`. Verify the installed package comes from the candidate build. Run the full release checks below only at final sign-off.

```sh
npm run verify
npm run lab:check
npm run mcp:check
npm run pack:check
```

## 5. Blind review and rollback

Freeze tuning first. For both generators hide hair, props and colour cues on 24 portraits. Match a profile to one of four front views in the same race and age band. Require at least 39 correct in 48 shuffled trials. Separately identify four trades in silhouette without hand props. Require 36 of 48. Record confusing pairs and the control scores.

Use the 12 holdout IDs for separate matched video pairs. Remove labels and randomize left and right independently. Keep the key private until at least five reviewers have each rated every pair, with a reason and a defect. Count ties in the denominator. Require at least 75% candidate preference and no race losing a majority. Report results by race and distance.

| SHA / device / backend | Stage and fixture | Expected and observed | Evidence path / timecode | Verdict and follow-up |
| --- | --- | --- | --- | --- |
| Pending | V0–V5 | Attach raw measurements and review counts | Pending | Awaiting final QA |

Keep revision 1 as default while any gate remains open. On regression restore the previous saved recipe or select revision 1, rebuild all levels and refresh cached picture strips. Check the saved ID, equipment, action and camera again. For a shared-path regression compare the pre-implementation build. Record the affected commit and fix before changing defaults.

## Review follow-up · 28 December 2026

Use the same commit for both rows. A locked capture now reuses elapsed seconds for matching clip and phase even when the characters have different tempos. For stress poses read the stress name instead of expecting a clip time.

- Check both eyelid margins. The lower margin now rises and both converge on the projected closure arc. Scrub talk on a braided subject, switch to a stress pose and return. Look for lingering expression, stale normals, a moving hair root or jitter at the ear.
- In the wardrobe try a locked apron and shield together, then remove the shield. The Lab should explain the hidden layer and restore it from the saved recipe. Inspect both halves of the tabard vent, belt, buckle and pouch under twist and stride. Check the sleeve, cape, hood and plate profiles across realms.
- Watch the heel to ball transition, thumb opposition, a carrying hand with a lantern, an idle listener, and the recovery after hammer impact. Foot pins require a ground sampler. The secondary swing is phase-driven and the grip uses shaft proxies.
- Check a detailed near GLB with moods enabled. Inspect the weights channel for blink, round, wide and tied hair when present. Ensure the bind pose has no extra hip translation. Inspect the emissive texture on a lantern in darkness. Compare mouth lining and lower lid highlights during a slow turn. Test the packed file separately.
- Measure CPU overhead from active facial normal updates, the increase in animation keys and the extra texture on emissive exports. Record any clipping with the recipe and frame. The support sampler works in the rest pose and does not guarantee clearance after extreme bends.

## Town activity acceptance

1. Run the activities group above on both backends. Inspect all 12 new movements from front and side at phases 0, 0.27, 0.5 and 0.76. Scrub across 1 → 0 and watch two full loops in real time. Flag wrist flips, locked knees, foot drift, abrupt resets and hands crossing the torso. Check each race, including short and tall builds.
2. Equip the fork on the right for dig and the axe on the right for chop. At phase 0.5 compare the visible tips with the soil and chopping block in the Plaza. Verify clearance on the backswing. Inspect empty-hand sow, harvest and craft at their stations. Repeat on sloping ground in a host scene with foot contacts enabled. Save both the actor transform and ground samples for any mismatch.
3. Start the Plaza with seed 1, 120 people and 8 animals. Vary town and increase distinct looks until a fork, an axe and free-handed pairs are available. Record actual assignments. Follow one market pair through the greeting, inspection, exchange and conversation. Check that the buyer reaches with the right hand and the seller with the left. Follow both sides of practice through attacks, blocks and evasions. Flag overlapping bodies, tools crossing bystanders or walkers entering stations.
4. Repeat at 30, 60 and 120 fps, including a long frame across a beat change. Watch paired timing, transitions to idle and continuity while moving between near, middle and far representations. Compare a promoted actor against its crowd phase. Verify nearby animals keep their own poses.
5. Export a humanoid GLB with every clip and play each new action in an independent viewer. Compare the contacts against the Lab. Record cold bake time, texture dimensions, GPU memory, frame times and GLB size against the previous eight-clip build with identical looks. Keep visual approval pending until reviewers have checked the recordings.
