# faces

![Faces of several peoples from close by](faces.jpg)

Faces of several peoples from close by.

Version 0.1, commit 10af1b7bf with changes not yet committed, 1920 × 1080, drawn by WebGPU, as the Lab starts.

Take it again:

```sh
npm run screenshots -- faces
```

By hand: give this to the tool `npc_render` of `mcp/server.mjs`, or set the same in the Lab (`npm run dev`).

```json
{
  "subjects": [
    {
      "preset": "innkeeper"
    },
    {
      "preset": "seed-keeper"
    },
    {
      "preset": "venemora-acolyte"
    },
    {
      "preset": "vault-councillor"
    },
    {
      "preset": "salvage-ironsmith"
    },
    {
      "preset": "elder"
    }
  ],
  "views": [
    "face"
  ],
  "columns": 3
}
```
