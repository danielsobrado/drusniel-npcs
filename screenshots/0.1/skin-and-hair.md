# skin-and-hair

![Skin, hair, brows and beards on detailed heads, from close by](skin-and-hair.jpg)

Skin, hair, brows and beards on detailed heads, from close by.

Version 0.1, commit 7fe43a273 with changes not yet committed, 1920 × 1080, drawn by WebGPU, as the Lab starts.

Take it again:

```sh
npm run screenshots -- skin-and-hair
```

By hand: give this to the tool `npc_render` of `mcp/server.mjs`, or set the same in the Lab (`npm run dev`).

```json
{
  "subjects": [
    {
      "preset": "neighbour",
      "npcId": "h-1",
      "set": {
        "detailed": true,
        "anatomy": true,
        "time": "noon",
        "wear-head": "none",
        "race": "human",
        "sex": 0
      }
    },
    {
      "preset": "neighbour",
      "npcId": "h-2",
      "set": {
        "detailed": true,
        "anatomy": true,
        "time": "noon",
        "wear-head": "none",
        "race": "human",
        "sex": 1
      }
    },
    {
      "preset": "neighbour",
      "npcId": "e-1",
      "set": {
        "detailed": true,
        "anatomy": true,
        "time": "noon",
        "wear-head": "none",
        "race": "elf",
        "sex": 1
      }
    },
    {
      "preset": "neighbour",
      "npcId": "d-1",
      "set": {
        "detailed": true,
        "anatomy": true,
        "time": "noon",
        "wear-head": "none",
        "race": "dwarf",
        "sex": 0
      }
    },
    {
      "preset": "neighbour",
      "npcId": "o-1",
      "set": {
        "detailed": true,
        "anatomy": true,
        "time": "noon",
        "wear-head": "none",
        "race": "orc",
        "sex": 0
      }
    },
    {
      "preset": "bandit-chief",
      "npcId": "b-1",
      "set": {
        "detailed": true,
        "anatomy": true,
        "time": "noon",
        "wear-head": "none"
      }
    },
    {
      "preset": "bandit-archer",
      "npcId": "b-4",
      "set": {
        "detailed": true,
        "anatomy": true,
        "time": "noon",
        "wear-head": "none"
      }
    },
    {
      "preset": "bandit-lookout",
      "npcId": "b-5",
      "set": {
        "detailed": true,
        "anatomy": true,
        "time": "noon",
        "wear-head": "none"
      }
    }
  ],
  "views": [
    "face"
  ],
  "columns": 4
}
```
