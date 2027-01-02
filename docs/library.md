# Using the people in a game

`@drusniel/procedural-npc` is what the Procedural NPC Lab shows; both use the same modules.

> Status: beta. The recipe format has its own version (`NPC_SCHEMA_VERSION`).

```text
@drusniel/procedural-npc
        +-- .            recipes, people and creatures as typed arrays, movement; no DOM, no renderer
        +-- ./presets    63 trades, townsfolk and livestock by realm
        +-- ./three      objects, crowds, builder, GLB
        +-- ./worker     builds bodies off the page's thread
```

## Install

three.js `>=0.187` is a peer dependency. Materials are node materials, so use `WebGPURenderer`; it falls back to WebGL 2.
The package is not on npm yet:

```bash
npm install github:danielsobrado/drusniel-npcs three
```

## Somebody close by

```ts
import { presetRecipe } from '@drusniel/procedural-npc/presets';
import { createNpcBuilder } from '@drusniel/procedural-npc/three';

const builder = createNpcBuilder({
  createWorker: () => new Worker(new URL('@drusniel/procedural-npc/worker', import.meta.url), { type: 'module' })
});
const smith = await builder.build(presetRecipe('smith', 'town-7-smith', 'stonehold'));
scene.add(smith);
smith.play({ clip: 'hammer' });

// Every frame
smith.update(seconds);

// Later
smith.dispose();
```

People stand on y = 0 and face +Z, in metres. `play` takes a clip with `speed` (metres a second, for `walk` and `run`),
`gaze` (`[turn, up]` in radians), `speaking` and `mood` (`{ name: 'smile', strength: 0.8 }`), and crosses over by itself.
Cloaks and tails swing after the object as you move it; pass `springs: false` for none. `smith.motion.pace` is their natural walking speed.

## Material modes and ownership

Revision 3 humanoids use anatomical UVs. Pass `materialMode` and `materialOwner` to `createNpc`, builder `build` or `createNpcCrowd`. Use the same stable renderer object for all users on a device. The default `procedural` graph needs no tile worker. `reduced` simplifies far shading. `hybrid` also builds shared detail maps for near and middle levels.

```ts
const person = createNpc(recipe, {
  materialMode: 'hybrid',
  materialOwner: renderer,
  onMaterialReady: () => invalidate()
});
```

For an on-demand renderer, schedule a frame when the maps arrive. Keep rendering with the initial material while they load. Call `person.dispose()` or `crowd.dispose()` when removing the final user. Avoid disposing a shared material directly. `materialStats()` from the Three entry point reports library-wide live leases, worker builds, cooperative fallbacks, cancellations, bytes and peak bytes. These count texture data with mips. Driver allocations and upload times require GPU profiling.

Regenerate meshes, expressions and exported pictures together after an upgrade. To disable the preview recreate the scene with `materialMode: 'procedural'`. For UV rollback restore the previous package pin and lockfile.

## Creatures

```ts
const wolf = await builder.build({ creatureId: 'den-3-wolf-1', kind: 'wolf' });
wolf.play({ clip: 'run', speed: 6 });
```

`CREATURE_KINDS` lists them and `CREATURES[kind]` has their label and group. They take the same paths as people: `builder.look`
for a crowd, `exportNpcGlb` for a file. `parseBeing` reads either sort of recipe. `livestock(town, culture, count)` gives the
animals a realm keeps. Their clips are `idle`, `alert`, `walk`, `run`, `eat`, `rest`, `attack` and `fly`; those without wings
have no `fly`, so ask `moverOf(dna).clips`.

## A crowd

```ts
import { townsfolk } from '@drusniel/procedural-npc/presets';
import { createNpcCrowd } from '@drusniel/procedural-npc/three';

const looks = await Promise.all(townsfolk('Highmarch', 'lumeshire', 12).map((recipe) => builder.look(recipe)));
const crowd = createNpcCrowd(looks, { copies: 32 });
scene.add(crowd);

const person = crowd.join(0, 0, Math.random()); // look, colours, phase
Object.assign(person, { x: 4, z: 2, yaw: 1 });
person.play('walk');

crowd.update(seconds, camera); // every frame
```

A crowd costs two draw calls for every look. `copies` is the room there is at first: more people take another draw call for
every so many, and nobody is left out. `limit` is the most it lets in; `join` throws beyond it. `play` throws for a clip the
body has not got. `crowd.drawn` says what became of everybody in the last frame (`middle`, `far`, `flat`, `hidden`, `culled`,
`gone`: together all of them) and the `draws` and `bytes` that took. A crowd may stand in a group that is moved or turned.
Who is seen is decided by a ball round everything the body does, wings and spears included. The distances and the band in
which nobody changes to and fro come from `config/quality.yaml`.

 Skinning runs on the graphics card from a texture
of baked poses. The game moves people by writing to their fields.

`await crowd.paint(renderer)`, once, photographs every look from 24 sides in three poses. From `flat` metres on (45) people are
then drawn as pictures, all in one draw call, lit by the scene and in their own colours. Pictures throw no shadow, and people who
bend over their work, or are seen from high above, keep a body. Every look takes 0.9 MB of graphics memory for it.

Skin is lit as skin, near and in a crowd: light spreads under it, red the furthest, so that shadows turn soft and warm where a
face is round. Pores show in the shine more than in the colour. How far, and how oily skin is, are rows of `config/skin.yaml`.
Three limits: the edge of a shadow that something else throws stays grey, light from the sky does not spread, and skin does not
stretch or slide when it moves.

To give somebody a face when the player comes near, build them with `builder.build` and only then set `person.hidden`. Their
clock goes on in the crowd, so the body can take over in the middle of a step:

```ts
const { clip, phase, speed, from } = person.moment;
npc.resume({ clip, phase, speed }, from);
person.hidden = true;
// Every frame, after crowd.update
npc.play({ clip: person.doing, speed: person.speed, phase: person.phase });
npc.update(seconds);
```

## The builder

`mesh`, `look` and `build` take a `priority` (`edit`, `export`, `close`, `variation` or `warm`) and a `signal` to take the order
back. The most urgent is built first, pictures and warmth never take the last free thread, and a worker that dies fails its
own order only. `cacheBytes` keeps finished bodies for whoever asks for the same shape again, in any colour; their numbers are
then shared and must not be written to. `bodyKey(recipe, levels, motion)` is the key they are kept by, for a cache of your own. `exportNpcGlb` takes a `mesh` that is built already, a `signal` and `progress`.

## Recipes

```ts
const recipe = normalizeNpcRecipe({
  npcId: 'town-7-anna', race: 'human', sexPresentation: 1, ageYears: 46,
  context: { culture: 'lumeshire', profession: 'innkeeper', wealth: 0.6 },
  overrides: { face: { nose: 0.8 }, hair: { style: 'braid' } }
});
```

What is left out is drawn from `npcId`. Every part has its own stream of random numbers, so changing the clothes never
changes the face. `overrides` fixes single values; `NPC_LIMITS` says how far they go.

`recipeOfResident(resident, culture)` makes a recipe for somebody of the World Simulator, or returns null for a people
without a body here. Its third argument takes what the game has settled already: `profession`, `revision`, a `tool` for the right
hand, and `shared`, which leaves out age and wealth so that people of one race, sex and trade can share a body.

`seed` is another name for `seedSalt`; giving both with different values is an error. A recipe is always written with `seedSalt`.

## Checking a body

`checkRig(mesh, joints, rig)` lists what is wrong with a body, and `strainOf(mesh, joints, rig, pose)` says how much of its
surface a pose tears or folds. `skeletonOf(dna)` gives `joints` and `rig`. Ask it for the rig of the body at hand: whoever has
`form: spider` has 67 bones, of which the first 42 are those of everybody else, and then a femur, a tibia and a tarsus for each
of eight legs, and an abdomen.

## Costs

Measured on the development machine, for a human in a tunic:

| Level | Triangles | Bones | Meant for |
| --- | --- | --- | --- |
| near | about 47,500 | 55 | a few metres |
| middle | about 12,500, with fingers closed for good round what is held | 25 | up to 13 m |
| far | about 3,500 | 21 | beyond |

Levels are built again from the same functions with fewer points. Nothing is thinned out afterwards.

## Not here yet

Children, and shadows of people drawn as pictures. `exportNpcGlb` writes plain GLB; packing is in the Lab and over MCP, so that
the library needs nothing but three.

## Town activities

Select a person in the Lab and open Motion → Doing → Clip. The additional movements use the same joints across all races. Peoples with `form: spider` or `form: coil` do them on eight legs or a tail, wear nothing that needs legs, and fall on their chest. In a game, use `npc.play({ clip: 'harvest' })` for a loop or `npc.hold('harvest', 0.5)` for a still. Equipment comes from the recipe. A clip does not replace it.

| Routine | Participants in order | Actions and setup |
| --- | --- | --- |
| farm | Grower | Sow and harvest with empty hands, then rest by the plants |
| field | Digger | Dig with a right-hand fork and clear the space in front |
| wood | Woodcutter | Chop with a right-hand axe over a block |
| workshop | Artisan | Craft and inspect with free hands |
| market | Buyer, seller | Face each other across a counter, greet, inspect, buy, sell and talk |
| practice | First and second sparring partners | Face one another with room to strike, block and dodge |

The Plaza assigns roles according to space, population, work share and equipment. For a custom scene, position the participants yourself. Use `toolContact(dna, 'chop')` or `toolContact(dna, 'dig')` from the package root to locate the impact in actor space. Transform it by the actor's position and orientation when placing props.

```ts
import { TownRoutine } from '@drusniel/procedural-npc/three';

// Both are distinct CrowdPerson instances returned by crowd.join.
const exchange = new TownRoutine('market', [buyer, seller], 0.25);
function tick(seconds: number) {
  exchange.step(seconds);
  crowd.update(seconds, camera);
}
```

The optional offset is a fraction of the routine. Give each actor one routine at a time. Step all routines before the single crowd update. Stop stepping a routine and call `exchange.release()` to return its actors to idle. The gestures leave inventory transfers, crop state and damage to the host game.

Edit [activities.yaml](../config/activities.yaml) to tune durations, sequences and station dimensions, then run `node scripts/generate-config.mjs`. Rebuild cached crowd looks with `builder.look` after upgrading. Each humanoid now stores 22 × 32 pose rows. Creatures use their own clip counts. Old motion buffers with incompatible sizes are rejected. Budget for larger humanoid motion textures and exports that include every clip.

For crowds following existing paths, create one `TownActivities` from the Three entry per town. Call `set(actor, intent, dna.wear)` at each stop and on departure (intent `walk`). Use `farm`, `workshop`, `wood`, `buy`, `sell` or `guard` for equipment-aware work and nearby pairs. Write position before `step(seconds)`, leave standing yaw to the coordinator and update every crowd once. Call `remove(actor)` before releasing a resident. Only stationary neighbours within the street limits in activities.yaml pair up.

## Fighting

`strike`, `block` and `dodge` go round; `hurt` and `fall` are done once and then held (`once` in activities.yaml). After `fall` the body lies on its back with its eyes shut until something else is played; `CrowdPerson.done` says when it is down. Life, reach and who hits whom stay with the host.

A host that keeps the time of a fight itself puts people at a moment with `pose`, every frame. `BLOW` says at which shares of `strike` the arm is drawn back furthest and the blow lands, the same for everybody:

```ts
import { BLOW } from '@drusniel/procedural-npc';

person.pose('strike', BLOW.lands); // the frame in which it hurts
person.play('hurt');               // the one who was hit
person.play('fall');               // and at the end of their life
```

The five trades `bandit-chief`, `bandit-bruiser`, `bandit-cutthroat`, `bandit-archer` and `bandit-lookout` are marked `outlaw` in wardrobe.yaml: a recipe can name them, but `townsfolk` and residents of the simulator never get them.

## Places without lamps

Where light is baked and no lamp of the scene reaches people, give the crowd a `lighting` function. It gets the colour, the world normal and `light`, eight numbers which the host writes to `CrowdPerson.light`, and returns the colour to draw and, if wanted, a `mask` of what is drawn at all. Such a crowd takes no more vertex buffers, and has bodies at every distance instead of pictures.
