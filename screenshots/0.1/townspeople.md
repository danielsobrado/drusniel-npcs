# townspeople

![Trades of a Lumeshire town](townspeople.jpg)

Trades of a Lumeshire town.

Version 0.1, commit a52e08d45 with changes not yet committed, 1920 × 1080, drawn by WebGPU, as the Lab starts.

Take it again:

```sh
npm run screenshots -- townspeople
```

By hand: give this to the tool `npc_render` of `mcp/server.mjs`, or set the same in the Lab (`npm run dev`).

```json
{
  "subjects": [
    {
      "preset": "imperial-magistrate"
    },
    {
      "preset": "lumina-cleric"
    },
    {
      "preset": "chartered-burgher"
    },
    {
      "preset": "border-pikeman"
    },
    {
      "preset": "guild-baker"
    },
    {
      "preset": "farmer"
    }
  ],
  "views": [
    "front"
  ],
  "columns": 6
}
```
