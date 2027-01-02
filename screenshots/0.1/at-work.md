# at-work

![People at their work](at-work.jpg)

People at their work.

Version 0.1, commit b9c50de6d with changes not yet committed, 1920 × 1080, drawn by WebGPU, as the Lab starts.

Take it again:

```sh
npm run screenshots -- at-work
```

By hand: give this to the tool `npc_render` of `mcp/server.mjs`, or set the same in the Lab (`npm run dev`).

```json
{
  "subjects": [
    {
      "preset": "smith",
      "set": {
        "clip": "hammer"
      }
    },
    {
      "preset": "farmer",
      "set": {
        "clip": "harvest"
      }
    },
    {
      "preset": "miner",
      "set": {
        "clip": "dig"
      }
    },
    {
      "preset": "guard",
      "set": {
        "clip": "strike"
      }
    }
  ],
  "views": [
    "side"
  ],
  "columns": 4
}
```
