# Using the people in a game

`@drusniel/procedural-npc` is what the Procedural NPC Lab shows; both use the same modules.

> Status: beta. The recipe format has its own version (`NPC_SCHEMA_VERSION`).

```text
@drusniel/procedural-npc
        +-- .            recipes, bodies as typed arrays, movement; no DOM, no renderer
        +-- ./presets    63 trades and townsfolk by realm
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
`gaze` (`[turn, up]` in radians) and `speaking`, and crosses over by itself. `smith.motion.pace` is their natural walking speed.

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

A crowd costs two draw calls for every look, whatever the number of people. Skinning runs on the graphics card from a texture
of baked poses. The game moves people by writing to their fields. To give somebody a face when the player comes near, build
them with `builder.build` and set `person.hidden`.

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
without a body here.

## Costs

Measured on the development machine, for a human in a tunic:

| Level | Triangles | Bones | Meant for |
| --- | --- | --- | --- |
| near | about 47,500 | 55 | a few metres |
| middle | about 12,000 | 25 | up to 13 m |
| far | about 3,500 | 19 | beyond |

Levels are built again from the same functions with fewer points. Nothing is thinned out afterwards.

## Not here yet

Impostors for very far people, mesh compression in the exported GLB, children, and creatures.
