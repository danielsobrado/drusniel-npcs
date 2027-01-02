# faces

![Faces of several peoples from close by](faces.jpg)

Faces of several peoples from close by.

Version 0.1, commit f99a28e28 with changes not yet committed, 1920 × 1080, drawn by WebGPU, as the Lab starts.

Take it again:

```sh
npm run screenshots -- faces
```

By hand: give this to the tool `npc_render` of `mcp/server.mjs`, or set the same in the Lab (`npm run dev`).

```json
{
  "subjects": [
    {
      "preset": "innkeeper",
      "set": {
        "detailed": true,
        "anatomy": true
      }
    },
    {
      "preset": "seed-keeper",
      "set": {
        "detailed": true,
        "anatomy": true
      }
    },
    {
      "preset": "venemora-acolyte",
      "set": {
        "detailed": true,
        "anatomy": true
      }
    },
    {
      "preset": "vault-councillor",
      "set": {
        "detailed": true,
        "anatomy": true
      }
    },
    {
      "preset": "salvage-ironsmith",
      "set": {
        "detailed": true,
        "anatomy": true
      }
    },
    {
      "preset": "elder",
      "set": {
        "detailed": true,
        "anatomy": true
      }
    }
  ],
  "views": [
    "face"
  ],
  "columns": 3
}
```
