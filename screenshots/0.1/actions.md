# actions

![CC0 Mesh2Motion actions retargeted onto Drusniel proportions](actions.jpg)

CC0 Mesh2Motion actions retargeted onto Drusniel proportions.

Version 0.1, commit 9e357ca6c with changes not yet committed, 1920 × 1080, drawn by WebGPU, as the Lab starts.

Take it again:

```sh
npm run screenshots -- actions
```

By hand: give this to the tool `npc_render` of `mcp/server.mjs`, or set the same in the Lab (`npm run dev`).

```json
{
  "subjects": [
    {
      "preset": "guild-baker",
      "set": {
        "clip": "cheer",
        "still": true,
        "moment": 0.5
      }
    },
    {
      "preset": "guard",
      "set": {
        "clip": "defend",
        "still": true,
        "moment": 0.5
      }
    },
    {
      "preset": "bandit-cutthroat",
      "set": {
        "clip": "crouchIdle",
        "still": true,
        "moment": 0.5
      }
    },
    {
      "preset": "chartered-burgher",
      "set": {
        "clip": "bow",
        "still": true,
        "moment": 0.5
      }
    },
    {
      "preset": "innkeeper",
      "set": {
        "clip": "dance",
        "still": true,
        "moment": 0.5
      }
    },
    {
      "preset": "farmer",
      "set": {
        "clip": "fishingCast",
        "still": true,
        "moment": 0.5
      }
    }
  ],
  "views": [
    "threeQuarter"
  ],
  "columns": 6
}
```
