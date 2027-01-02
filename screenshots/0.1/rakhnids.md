# rakhnids

![Rakhnids on the bones of eight legs: a walk, a blow and a fall](rakhnids.jpg)

Rakhnids on the bones of eight legs: a walk, a blow and a fall.

Version 0.1, commit 020f202eb with changes not yet committed, 1920 × 1080, drawn by WebGPU, as the Lab starts.

Take it again:

```sh
npm run screenshots -- rakhnids
```

By hand: give this to the tool `npc_render` of `mcp/server.mjs`, or set the same in the Lab (`npm run dev`).

```json
{
  "subjects": [
    {
      "preset": "neighbour",
      "npcId": "r-4",
      "set": {
        "detailed": true,
        "anatomy": true,
        "race": "rakhnid",
        "sex": 1,
        "clip": "walk",
        "moment": 0
      }
    },
    {
      "preset": "neighbour",
      "npcId": "r-4",
      "set": {
        "detailed": true,
        "anatomy": true,
        "race": "rakhnid",
        "sex": 1,
        "clip": "walk",
        "moment": 0.5
      }
    },
    {
      "preset": "bandit-bruiser",
      "npcId": "r-5",
      "set": {
        "detailed": true,
        "anatomy": true,
        "race": "rakhnid",
        "sex": 0,
        "clip": "strike",
        "moment": 0.4
      }
    },
    {
      "preset": "neighbour",
      "npcId": "r-4",
      "set": {
        "detailed": true,
        "anatomy": true,
        "race": "rakhnid",
        "sex": 1,
        "clip": "fall",
        "moment": 1
      }
    }
  ],
  "views": [
    "threeQuarter",
    "side"
  ],
  "columns": 4
}
```
