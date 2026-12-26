# Procedural NPC Lab

Medieval townsfolk of six races made entirely in code: body, face, hair, clothes, tools and movement. A library for
Three.js games (`@drusniel/procedural-npc`) and a realtime Lab to design with it.

![Six races side by side](docs/images/races.jpg)

- **The same id is always the same person.** A recipe is a few lines of JSON; everything else is drawn from its id.
- **Six races:** human, elf, dark elf, dwarf, goblin and orc, as rows in `config/races.yaml`.
- **63 trades** in ten kinds of dress, from the neighbour to the deep warden, as rows in `config/wardrobe.yaml`.
- **Eight movements** that fit every body: idle, guard, walk, run, talk, hammer, tend and pray. Pace follows the length of the legs.
- **Three levels of detail**, and crowds at two draw calls for every different body.
- **GLB export** with baked textures, 55 bones and all clips.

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
| **Plaza** | 8 to 1000 people of a realm walking, talking and working |
| **Walk** | Cross the square as the person you made: keys, or a thumb stick on a phone |

Lock a section to keep it while the rest is drawn again. Compare two versions with **A/B**, share a person as a link, and
save projects or recipes as files. The Lab works on phones, upright and sideways.

`/?thumbnails` on the dev server draws the library's pictures anew after bodies or clothes change.

## Use the people in a game

See [the library guide](docs/library.md) and [`examples/three-crowd`](examples/three-crowd/main.ts).

## Improve them from an AI assistant

`mcp/server.mjs` is an MCP server that pictures people, changes them and compares before and after, without opening a
window. See [pictures over MCP](docs/mcp.md).

## Checks

```bash
npm test             # bodies, clothes, movement, recipes, crowds
npm run build        # the Lab
npm run pack:check   # the package, installed in a project of its own
npm run mcp:check    # the MCP server, through a real client
```

MIT. No scanned, drawn or downloaded assets are used.
