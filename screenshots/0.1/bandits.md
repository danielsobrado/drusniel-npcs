# bandits

![An outlaw band](bandits.jpg)

An outlaw band.

Version 0.1, commit 87a20a694 with changes not yet committed, 1920 × 1080, drawn by WebGPU, as the Lab starts.

Take it again:

```sh
npm run screenshots -- bandits
```

By hand: give this to the tool `npc_render` of `mcp/server.mjs`, or set the same in the Lab (`npm run dev`).

```json
{
  "subjects": [
    {
      "preset": "bandit-chief"
    },
    {
      "preset": "bandit-bruiser"
    },
    {
      "preset": "bandit-cutthroat"
    },
    {
      "preset": "bandit-archer"
    },
    {
      "preset": "bandit-lookout"
    }
  ],
  "views": [
    "threeQuarter"
  ],
  "columns": 5
}
```
