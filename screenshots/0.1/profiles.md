# profiles

![Front and side profiles across sexes, ages and peoples](profiles.jpg)

Front and side profiles across sexes, ages and peoples.

Version 0.1, commit 777d98ce7 with changes not yet committed, 1920 × 1080, drawn by WebGPU, as the Lab starts.

Take it again:

```sh
npm run screenshots -- profiles
```

By hand: give this to the tool `npc_render` of `mcp/server.mjs`, or set the same in the Lab (`npm run dev`).

```json
{
  "subjects": [
    {
      "preset": "smith",
      "npcId": "div-1",
      "set": {
        "detailed": true,
        "anatomy": true,
        "sex": 0,
        "age": 24
      }
    },
    {
      "preset": "innkeeper",
      "npcId": "div-2",
      "set": {
        "detailed": true,
        "anatomy": true,
        "sex": 1,
        "age": 26
      }
    },
    {
      "preset": "elder",
      "npcId": "div-3",
      "set": {
        "detailed": true,
        "anatomy": true,
        "sex": 0,
        "age": 66
      }
    },
    {
      "preset": "chartered-burgher",
      "npcId": "div-4",
      "set": {
        "detailed": true,
        "anatomy": true,
        "sex": 1,
        "age": 42
      }
    },
    {
      "preset": "salvage-ironsmith",
      "npcId": "div-5",
      "set": {
        "detailed": true,
        "anatomy": true,
        "sex": 0,
        "age": 38
      }
    },
    {
      "preset": "venemora-acolyte",
      "npcId": "div-6",
      "set": {
        "detailed": true,
        "anatomy": true,
        "sex": 1,
        "age": 180
      }
    }
  ],
  "views": [
    "face",
    "faceSide"
  ],
  "columns": 4
}
```
