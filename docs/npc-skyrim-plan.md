# From today's people to Skyrim's level

**Plan · 28 December 2026** · Library at `62f3f26`, detailed generator (`revision: 2`), which the game uses in every eligible town. Built so far: the lower lip, and the look of the dark elves as far as today's generator allows.

This is the next step for the [visual plan](procedural-npc-aaa-visual-plan.md). It does not replace V0–V5. Orcs and goblins have [a plan of their own](orc-goblin-art-direction.md), which this one shares its face rebuild with. It says what the pictures show, why, and in which order to mend it. Skyrim is the yardstick for how convincing a person looks. Drusniel keeps its own races, clothes and colours.

## Where we stand

Our pictures: [faces](images/review-faces.jpg), [bodies](images/review-bodies.jpg), [poses](images/review-poses.jpg), [as drawn from 13 to 45 m](images/review-far.jpg).
Skyrim, on UESP: [Nords](https://en.uesp.net/wiki/Skyrim:Nord), [Orcs](https://en.uesp.net/wiki/Skyrim:Orc), [Dark Elves](https://en.uesp.net/wiki/Skyrim:Dark_Elf), [a Whiterun guard](https://en.uesp.net/wiki/Skyrim:Whiterun_Guard), [a smith](https://en.uesp.net/wiki/Skyrim:Eorlund_Gray-Mane). Its pictures are linked, not copied. They are lit differently from ours, so shapes compare better than colours. No reliable figures for its triangles or textures were found, so none are given.

| | Skyrim | Ours | Gap |
| --- | --- | --- | --- |
| Eyes | Deep under a heavy brow, narrow, dark lash line, small highlight | Wide and bright, much white, no lashes, brows are thin tubes lying on the skin | Large |
| Nose, mouth | Clear bridge, wings and nostrils; full lips, closed | Slots down the sides of the nose; lower lip missing, teeth showing at rest | **Broken** |
| Face planes | Cheekbone, hollow, jaw and chin catch the light; people look hard-worn | Smooth egg with a red patch on each cheek | Large |
| Skin | Pores, stubble, colour that changes over the face, dirt, scars, war paint | One tone; wrinkles run in level bands like wood grain | Large |
| Hair | Overlapping strips of strands, a parting, soft roots, loose ends | A smooth cap with a saw-toothed edge, and thick cords | Large |
| Ears, neck | Folded ear; neck muscles run into broad shoulders | Flat blades; a tube in a collar that stands well clear of it | Large |
| Body | Weight, muscle, wide stance, arms away from the trunk | Narrow waist on everyone, balls for shoulders, soft arms | Medium |
| Clothes | Many layers: wrapped scarf with deep folds, crossed straps, scales, mail, stitched seams | One smooth tube to a garment, printed trim, faint folds | Large |
| Colour | Earth colours, one strong accent, grime | Clean pink, violet and blue over large areas | Medium |
| At 13–45 m | The same person, simpler | Hair breaks through the face as dark patches; tabard and belt sink into what is under them | **Broken** |
| Variety, crowd, no two alike | Named people by hand, shared faces for guards | Every person different, six races, 63 trades, cheap to draw | **We lead** |

More triangles are not the answer: a near person already has 40,000 to 55,000. They are in the wrong places, and the surface on them says too little.

## Why

Traced in the code, and measured on the test people where a number is given.

1. **Missing lower lip.** [`mouth.ts`](../src/library/body/mouth.ts) gives each lip the middle of the head as its inside. The lower lip rolls the other way, so all its triangles face inwards (128 of 128, or 160 of 160, in all six people checked) and were not drawn. Detailed generator only. Mended on 28 December, with a test.
2. **Slots beside the nose.** [`HeadShape.cast`](../src/library/body/HeadShape.ts) finds the skin along rays from the middle of the head. The side of a nose lies along such a ray, so it becomes a single step of 24 mm that can fold over itself. Of 63 trades, 22 have such folds, and the steepest step is 36.7 mm. In the original generator it is 20 and 29.0 mm. Any grid cast this way also cannot make nostrils, lips or an ear properly.
3. **Patches on far faces.** The hair in [`hair.ts`](../src/library/body/hair.ts) covers the face too and is only pushed 2% of a head under the skin where none grows. The far face and the far cap have different, coarse facets, so the hair comes through. Belts and tabards sink in the same way: their gap is fixed in millimetres while facets get larger. Both generators. The hair is mended since 28 December: it ends where none grows.
4. **Skin without a map.** All detail comes from noise in metres ([`surface.ts`](../src/library/three/surface.ts)). It cannot know where an eyelid or a cheek is, except by a few masks on vertices. Wrinkles are stretched noise, hence the wood grain.
5. **Clothes follow one ring.** [`Cover`](../src/library/clothes/Cover.ts) is one radius round the body with sine waves for folds. It cannot overlap, hang from a shoulder or bunch at a belt.

Seen but not traced yet: trousers coming through the tunic in the stride and crouch poses; cuffs standing off the wrist like hoops; the nose guard floating before the helmet. The torn edges of mantles and cape collars are mended since 2 January 2027: cape, shawl and fur are one cloth laid on trunk and sleeves together (`shoulders` in [`outer.ts`](../src/library/clothes/outer.ts)).

## The work, in order

Each step can be shipped alone. Sizes: S one or two files, M several, L a new part.

### 1. Mend what is broken · S–M · in the game first

- ~~Turn the lower lip outwards.~~ Done.
- The Lab sometimes takes its first picture before the person is there: only the shadow shows. Wait for the first drawn frame, or comparisons cannot be trusted.
- Leave out the parts of the hair and beard that grow nothing, instead of hiding them under the skin.
- Give layers a gap that grows with the facets below them: at least the depth of the arc a facet cuts off, for both layers. Applies to belts, tabards, aprons, collars and hats at every level.
- Close the folds at the nose by moving points along the slope of the shape, not only along the ray. This is a stopgap until step 2.
- Trace and mend the four faults listed as not traced.

**Done when** new tests pass for all 63 trades at all three levels: both lips face out; seen from 26 directions, nothing but skin, eyes, brows, beard and hat lies outermost on the face; no folded cell on the face; a belt is outermost all round. Check the walk, stride and crouch poses by picture.

### 2. A face with proper loops · L · the biggest gain

- Replace the cast grid by one fixed layout of points, with rings round each eye, the mouth and each nostril, a ridge line for the nose and a folded ear. Put it on the shape by following the slope of the distance field from landmarks. Keep the shape itself, so people stay who they are.
- The same layout for everybody gives every face the same map coordinates. Step 3 needs that. Middle and far are the same layout with rings left out, so the levels agree.
- Reshape: brow ridge over the eye, eyeball set deeper, upper lid resting on the iris, a lash line, a hollow under the cheekbone, nose wings, philtrum, jaw corner, chin. Different by sex, age and race.
- Neck: the two muscles from ear to breastbone, the slope to the shoulder, a throat. Collars fit to it.

**Done when** the nearest triangles stay within today's limit (95% at or below 57,500), the mood and blink tests pass, and twelve faces in plain clay next to Skyrim's read as people without hair or colour.

### 3. Skin and hair that hold up at 1 m · M–L

- **Skin.** Make a few shared face maps in code, once, on demand: pores, folds by age, stubble, colour zones, lip and lid detail. Mix them per person from the look table. They are textures, so they need none of the eight vertex buffers, which are all in use. Replace the red cheek patch. Offer dirt, scars and war paint as layers of the same map.
- **Eyes.** Shadow from the upper lid on the ball, a wet lower rim, a less white white.
- **Hair.** Strips with a strand map and cut-out edges, in three layers over a thin base: undercoat, body, loose ends. A parting, roots that thin out at the brow, brows and beards made the same way. Middle keeps the large strips and far a closed shape.
- Watch the cost of cut-out edges in a crowd. Close people are six at most; the crowd draws middle and far.

**Done when** close-ups at 0.7 m and 2 m hold in noon, overcast, evening and doorway light, with no crawling edges when the camera moves.

### 4. Clothes with layers and weight · L

- Folds from causes: pulled in at the belt, hanging from the shoulder, bunched at elbow and knee. The large ones are geometry, the small ones a map made in code for each cut.
- Real panels over panels: scarf and hood wrapped round the neck, straps across the chest, a skirt of mail under a coat, scales and lames, seams with stitches, thick hems.
- Finer mail: rings are 12.5 mm across now and read as beads.
- Bodies: straight waists for most men, forearm and calf, a shoulder that is part of the sleeve, a wider stance for guards and smiths.
- Colours by what a dye costs: strong dyes for the rich and for a badge, earth and undyed wool for the rest. Grime at hem, knee and cuff by trade.
- Start with the guard, the smith and the neighbour, since towns are full of them. Then the other trades by data.

**Done when** the three read by outline alone at 20 m, and all stress poses show no skin or trousers through a coat.

### 5. Prove it in the game · M

- Same spot, hour and people in Hatleham and in one large town, before and after each step: 1 m, 5 m, 20 m and 40 m.
- Time it on the RTX 5050 laptop through the world builder's long-run queue. The new version has not been timed; the last figure, 0.3 ms for 15 people, is from the old one.
- Turn the V boxes of the visual plan from open to done as their evidence arrives.

## One face rebuild for every race

Step 2 here and P1–P3 of the [orc and goblin plan](orc-goblin-art-direction.md) are one piece of work. Do it once, with that plan's landmarks, morphology ranges, dental arch and clay review, and with dark elves and humans beside the orcs and goblins from the first sheet.

- **Release.** It becomes generator revision 3, as that plan says. Revisions 1 and 2 keep their shape. Repairs of plain faults, like the lip, go into revision 2 as well, since the towns use it.
- **Layout of the face.** The orc plan keeps the grid cast from the middle of the head and stitches patches in for nostrils, lips and ears. That does not mend the slots beside the nose: they are on its outer side, where the grid itself makes a step of 24 mm. So the nose needs a patch from bridge to wing at the least. The fixed layout of step 2 covers all of it and gives the shared map coordinates that skin needs. Build the fixed layout first, on the bald clay heads. Fall back to patches if it cannot follow an orc's jaw.
- **Ears.** Pointed, never blades. Goblins come down from 2.63 face widths, tip to tip, to 1.70–2.20.

### Grey heads

A preview of the new head and facial motion. No town, recipe or export uses it.

![Human, elf, dark elf, dwarf, orc and goblin in clay](images/clay-heads.jpg)

[Without ears and tusks](images/clay-heads-plain.jpg) · [Women, age and weight](images/clay-people.jpg) · [Six people of each race](images/clay-crowd.jpg) · [Mouths](images/clay-mouths.jpg) · [Talk](images/clay-talk.jpg) · [Expressions](images/clay-expressions.jpg). Take them again with `npm run clay`; `scripts/clay.mjs` says how to choose sheets, people, views, close-ups and wire.

- **The fixed layout works.** [`faceNet.ts`](../src/library/face/faceNet.ts) has rings round eyes, nostrils and mouth, the same for everybody. One side is found and the other mirrors it. It follows the orc's underbite, so patches are not needed.
- **A race is a row** in [`anatomy.yaml`](../config/anatomy.yaml): skull, cheekbone, brow, eye, nose, mouth, jaw, neck, ear and tusk, in heads.
- **A person is a race moved by rules** in [`head-variation.yaml`](../config/head-variation.yaml): what a woman, years and weight change, and sixteen traits of one's own that each move several measures together. Every trait has its own stream from the id, so a trait added later changes nobody. Years change skin and cartilage, never the bones. The soft parts of the two sides differ by a few thousandths of a head, and the bones and eyes do not ([`uneven.ts`](../src/library/face/uneven.ts)).
- **The mouth has an inside.** [`Arch.ts`](../src/library/face/Arch.ts) fits a dental arch under the skin of each face; [`teeth.ts`](../src/library/face/teeth.ts) puts 14 teeth to a jaw on it, with gums and a tongue. An orc's lower arch stands before the upper one, and its tusks take the place of the lower canines and grow from their sockets. `teeth` in `anatomy.yaml` says how long, pointed and crooked they are.
- **Jaw and lips move.** Every point knows how much of it goes with the jaw, as a bone would need it; [`moves.ts`](../src/library/face/moves.ts) adds `smile`, `round`, `wide` and `snarl`, the first three named as today's moods. [`faceMouth.test.ts`](../tests/faceMouth.test.ts) tries seven poses on four people of each race, and three and a half seconds of talk on one: no tooth or gum may stand before the skin, closed lips stay closed, and nothing moves about the eyes.
- **Lips give way to tusks.** [`yield.ts`](../src/library/face/yield.ts) presses the skin aside where a tusk passes, in every pose, as the lips slide along it. In the game this needs a correction to each shape, as bones alone do not do it.
- **Talk.** [`speech.ts`](../src/library/face/speech.ts) says how the mouth of somebody stands at any moment: vowels that run into each other, lips that close between them, and breaths. An id always says the same.
- **A few steps away** `buildBust(anatomy, { far: true })` leaves out teeth, gums and tongue, but keeps tusks: about 14,000 triangles in place of 20,700. The skin itself is not yet simpler.
- **Cost.** About 20,700 triangles for a bald head with ears, eyes and teeth, and about 0.05 to 0.15 s to build, less than half of what the second round first took: the form is one row of numbers, and the slope of the skin is not asked for in every round. For crowds it still belongs in the worker. As an id always gives the same head, results can be kept on disk after the first visit, or made ahead for named people.
- [`face.test.ts`](../tests/face.test.ts) checks that the skin is whole and not inside out, that fewer than 0.1% of skin triangles fold in the middle of a race and 0.8% in 36 different people, that a person stays the same, and that ears, mouth, bite and nose keep to the ranges of the orc and goblin plan. The orc's bite now reaches the 0.035 that plan starts from.

The rough line of the jaw in the first round's pictures was mostly the viewer's: each picture wore the shadows of the one before.

**Moods on the mouth, shut lids and hair.** Sad, angry, surprised and pained now move the mouth as well as brows and lids: `frown`, `stretch`, `lift`, `cheek` and `pout` of each mood in [face motion settings](../config/face-motion.yaml). Shut lids meet in a line (`crease`). The hair cap and the jaw's beard leave out their triangles where nothing grows, in every revision: they came through beside the nose, and through the chin when the jaw opened. The beard no longer leaves a strip above the moustache. [`hairCover.test.ts`](../tests/hairCover.test.ts) checks it. The folds of [old faces](../src/library/face/age.ts) are as wide as the mesh can follow; [`faceAge.test.ts`](../tests/faceAge.test.ts) keeps them from turning into teeth.

**Eye and expression pass.** [The lid rings](../src/library/face/faceNet.ts) now track which points meet at closure, including the lining behind the rim. [Eye motion](../src/library/face/eyes.ts) turns each iris around its globe, limits convergence on nearby targets and moves the upper and lower lids over the cornea. Sad, angry, surprised and pained expressions move the brow ridge and change the aperture. [Face motion settings](../config/face-motion.yaml) use head heights and radians. [The sampler](../src/library/face/performance.ts) reads the body's eye rotation and blink clock and combines them with seeded speech. In the clay tool, a person's explicit moves override the sampled ones.

**Geometry check.** Compared with `8a81de1`, the six unvaried heads went from 77 to 26 inward-facing skin triangles out of 53,832. The goblin went from 18 to 6 and the orc from 10 to 4. Each still uses 8,972 triangles for the outer skin. For each race, build the neutral head net and count skin triangles whose geometric normal points against the field normal at their centre, as in [face.test.ts](../tests/face.test.ts). This check covers the rest mesh before asymmetry and animation. It does not establish visual acceptance.

**Pending visual check.** From a checkout with the Lab dependencies and Chrome installed, create the output directory and run the following.

```sh
mkdir -p renders
npm run clay -- renders expressions gaze talk
npm run clay -- renders/eye-profile.jpg '{"races":["goblin","orc"],"views":["front","threeQuarter","side","under"],"people":[{"race":"goblin","id":"profile-1","moves":{"blink":1}},{"race":"orc","id":"profile-2","moves":{"target":[1,0,5],"angry":0.8},"talking":0.35}]}'
```

Compare all rows at the same scale. The eyes should follow a single point with no rim gap, iris leak or lid inversion. Check the nose sidewall, mouth corners, tusk sockets and neck silhouette under grazing light. Repeat with `wire` and `far` separately. For a blink sequence on a fixed ID use `moves.blink` at 0, 0.25, 0.5, 0.75 and 1 while keeping `talking` fixed. Record failures with the ID, view, time, moves and backend. Keep the existing images as historical references until recaptured.

### Full characters in revision 3

The Lab now builds the head on a skinned body. The near mesh has a lined mouth, separate teeth, fitted brows, scalp and beard detail, eyelid morphs and speech. The jaw rotates and moves forward. Middle and far meshes use subsets of the same landmark grid. The renderer adds crease relief and skin colour variation from masks in rest space. The clay shots above still show the separate preview.

[Review the full characters](orc-goblin-art-direction.md#revision-3-review) before marking this step accepted. Check folds at the nose and lips, animated tusk clearance, hair and collar fit, transitions and playback in a separate GLB viewer.

## Dark elves

Target, from the reference given on 28 December: blue-grey skin, white hair, dark eyes, and a face that would pass for a human's but for its ears and bones.

| | Now, in `races.yaml` and `wardrobe.yaml` | Still to come, and with which step |
| --- | --- | --- |
| Skin | Blue-grey, from pale slate to deep. Lips and cheeks go darker, not pink | Pores, darker sockets and cheek hollows, cool light on the cheekbones, pale face paint (3) |
| Hair | White to silver, mostly long or braided. Dark brows | Parting, hair swept behind the ears, thin braids at the side, loose strands (3) |
| Eyes | Dark brown to grey, some pale blue. Smaller | Upper lid over the iris, dark lash line, deeper sockets (2) |
| Ears | Short, pointed, lying back | Folded rim and bowl (2) |
| Bones | Higher cheeks, stronger jaw, fuller lips, smaller nose | Clear planes: brow, cheekbone, hollow, jaw corner (2) |
| Clothes | Deep blue, black and slate with silver trim; no clashing second dye | Stiff collar and shoulder points, engraved silver edges, layered sleeves, dark gloves, a brow gem for the high houses (4) |

These are where most people of the race lie. Everybody still differs, and what a recipe sets by hand wins.

## Decision to take after step 2

The rule so far is that everything is made in code, without downloaded or scanned heads. That is enough for clothes, bodies, hair and everything seen from a few metres. Faces at conversation distance are the risk.

**Recommendation:** do step 2 in code. If its clay faces do not convince, allow one neutral head with a free licence (CC0) as the starting layout, shaped by the same settings. Races, ages and people would still come from code. It is worth deciding on pictures, not beforehand.

## Not part of this

Speech with voices, cloth simulation, single hairs, light passing through skin for whole crowds, and new trades. Each costs much and shows less than the steps above.
