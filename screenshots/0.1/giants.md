# giants

![Giants, heavy and weathered](giants.jpg)

Giants, heavy and weathered.

Version 0.1, commit a52e08d45 with changes not yet committed, 1920 × 1080, drawn by WebGPU, as the Lab starts.

Take it again:

```sh
npm run screenshots -- giants
```

By hand: give this to the tool `npc_render` of `mcp/server.mjs`, or set the same in the Lab (`npm run dev`).

```json
{
  "subjects": [
    {
      "preset": "smith",
      "npcId": "g-1",
      "set": {
        "detailed": true,
        "anatomy": true,
        "race": "giant",
        "sex": 0
      }
    },
    {
      "preset": "farmer",
      "npcId": "g-2",
      "set": {
        "detailed": true,
        "anatomy": true,
        "race": "giant",
        "sex": 1
      }
    },
    {
      "preset": "bandit-bruiser",
      "npcId": "g-3",
      "set": {
        "detailed": true,
        "anatomy": true,
        "race": "giant",
        "sex": 0
      }
    },
    {
      "preset": "neighbour",
      "npcId": "g-4",
      "set": {
        "detailed": true,
        "anatomy": true,
        "race": "giant",
        "sex": 0
      }
    }
  ],
  "views": [
    "threeQuarter"
  ]
}
```
