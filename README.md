# Procedural NPC Lab

**Detailed procedural NPCs** are available under Person → Who → Detailed generator or with `revision: 2`. Revision 1 remains the default pending [final visual QA](docs/procedural-npc-visual-qa.md). The V0–V5 checkboxes track acceptance evidence.

**Anatomical heads** are available under Person → Who → Anatomical head or with `revision: 3`. This is a procedural preview for every race. Switch it off for revision 2. See the [implementation and visual review checklist](docs/orc-goblin-art-direction.md#revision-3-review).

The [UV and texture baking plan](docs/procedural-uv-and-texture-baking-plan.md) tracks measured skin UV overlaps, shared crowd materials, GLB export and the performance checks for rollout.

The [procedural character realism and locomotion plan](docs/procedural-character-realism-and-locomotion.md) specifies revision 4 anatomy, animation, dialogue detail and acceptance checks. Enable Person → Who → Procedural realism for the opt-in preview. For slow motion, select Run and add `?detail=dialogue&gait=sprint&rate=0.5&materials=hybrid` to the Lab URL. See the [progress ledger](docs/procedural-character-realism-and-locomotion.md#progress-ledger) for open work and deferred visual QA.

Medieval townsfolk of ten races, and the animals and monsters round them, made entirely in code: body, face, hair, clothes, tools and movement. A library for
Three.js games (`@drusniel/procedural-npc`) and a realtime Lab to design with it.

![Six races side by side](docs/images/races.jpg)
![Gnomes, giants, rakhnids, serpents and the newest trades](docs/images/more-peoples.jpg)

- **The same id is always the same person.** A recipe is a few lines of JSON; everything else is drawn from its id.
- **Ten races:** human, elf, dark elf, dwarf, goblin, orc, gnome, giant, and two without legs: the eight-legged rakhnid and the serpent with its tail. They are rows in `config/races.yaml`; `form` says what is under the trunk. A rakhnid stands on a skeleton of its own, with three bones in each leg, and every step turns those bones.
- **63 trades** in ten kinds of dress, from the neighbour to the deep warden, as rows in `config/wardrobe.yaml`.
- **Eleven creatures** from one kit of bones and shapes: dog, sheep, ox, horse, wolf, boar, stag, bear, warg, drake and wyvern, as rows in `config/creatures.yaml`. They stand, look up, walk, run, eat, rest and attack; winged ones fly.
- **Seven expressions** for every face, and marks on one side only: an eye patch, a blind eye, a torn ear, a broken tusk or horn, one shoulder of armour, a face that is not its own mirror image.
- **Cloaks and tails swing** after whoever wears them.
- **Twenty movements** on a shared procedural rig, including farming, craft work, market exchanges and sparring. See [town activities](docs/library.md#town-activities) for equipment and paired timing.
- **Three levels of detail**, and crowds at two draw calls for every different body. From 45 m on, one draw call shows everybody as pictures.
- **GLB export** with baked textures, bones, expressions and all clips, packed to about a tenth if wanted.

![Eleven creatures side by side](docs/images/creatures.jpg)

![A square with 120 people](docs/images/plaza.jpg)

## The Lab

```bash
npm install
npm run dev
```

| Scene | What it is for |
| --- | --- |
| **Person** | One person, close up or whole, with every setting |
| **Line-up** | Variations, races, ages, wealth or levels of detail side by side |
| **Plaza** | 8 to 1000 people of a realm walking, talking and working, with their animals |
| **Walk** | Cross the square as the person you made: keys, or a thumb stick on a phone |

![The Lab: six variations under the person on stage](docs/images/lab.jpg)

In **Person** there are three ways to go about it, from quick to exact:

1. **Variations** at the foot of the stage: take one of six (`1` to `6`), or ask for six others (`N`). *Subtle*, *Balanced*
   and *Wild* say how far they go. Lock race, age, face, body, clothes or colours to keep them. What you set by hand locks
   itself, and undo brings back the last six.
2. **On the body:** click a part, then drag it: sideways for one measure, up and down for another. Close to the face (`V`),
   eyes, nose, mouth, chin, cheeks, ears and hair are parts of their own.
3. **Settings** on the right, with every number. **Check** shows wires, bones, levels of detail and hard poses, where cloth
   and joints give way first.

The library has **People** and creatures (tame, wild and monsters). A creature takes the place of the person on stage, and has its
own settings, line-ups, link and export. In the library, **Same person** puts another trade's clothes on whoever is there; **Somebody new** draws another person.
The camera menu has framings and three lenses. Compare two versions with **A/B**, share a person as a link, and
save projects or recipes as files. The Lab works on phones, upright and sideways.

`/?webgl` runs the Lab without WebGPU. `/?thumbnails` on the dev server draws the library's pictures anew after bodies or clothes change.

## Use the people in a game

See [the library guide](docs/library.md) and [`examples/three-crowd`](examples/three-crowd/main.ts).

## Improve them from an AI assistant

`mcp/server.mjs` is an MCP server that pictures people, changes them and compares before and after, without opening a
window. See [pictures over MCP](docs/mcp.md).

Whether people find the Lab easy is not measured yet: [the usability test](docs/usability-test.md) says how to.

## Checks

```bash
npm test             # bodies, creatures, faces, clothes, movement, recipes, crowds, packing
npm run build        # the Lab
npm run pack:check   # the package, installed in a project of its own
npm run mcp:check    # the MCP server, through a real client
```

## Other Drusniel projects

| Project | What it is | Links |
|---|---|---|
| Lore | The world of Drusniel: its story, realms and peoples | [Site](https://www.drusniel.com/) · [Code](https://github.com/danielsobrado/drusniel) |
| Gods' End | A third-person exploration demo in the browser, set in that world | [Play](https://gods-end.com/) · [Code](https://github.com/danielsobrado/drusniel-gods-end) |
| World Builder | Three.js WebGPU RPG world builder, editor and simulation on Azgaar maps | [Code](https://github.com/danielsobrado/drusniel-world-builder) |
| Stones | Boulders, cliffs, spires and carved rocks | [Lab](https://danielsobrado.github.io/drusniel-procedural-stones/) · [Code](https://github.com/danielsobrado/drusniel-procedural-stones) |
| Houses | Medieval houses, towers, gates, walls and street props | [Lab](https://danielsobrado.github.io/drusniel-procedural-houses/) · [Code](https://github.com/danielsobrado/drusniel-procedural-houses) |
| Textures | Layered procedural materials, with PBR export | [Lab](https://danielsobrado.github.io/drusniel-procedural-textures/) · [Code](https://github.com/danielsobrado/drusniel-procedural-textures) |
| Valleys | Grass, trees, undergrowth and whole planted valleys | [Lab](https://danielsobrado.github.io/drusniel-procedural-valleys/) · [Code](https://github.com/danielsobrado/drusniel-procedural-valleys) |
| NPCs | Medieval townsfolk of ten races, plus animals and monsters *(this project)* | [Code](https://github.com/danielsobrado/drusniel-npcs) |
| Population Simulator | Deterministic town simulation of people, trade, rumours and plots | [Lab](https://danielsobrado.github.io/drusniel-population-simulator/) · [Code](https://github.com/danielsobrado/drusniel-population-simulator) |

CC BY-NC-ND 4.0. No scanned, drawn or downloaded assets are used.
