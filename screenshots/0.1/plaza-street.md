# plaza-street

![The crowd at eye height](plaza-street.jpg)

The crowd at eye height.

Version 0.1, commit b9c50de6d with changes not yet committed, 1920 × 1080, drawn by WebGPU, as the Lab starts.

Take it again:

```sh
npm run screenshots -- plaza-street
```

By hand: give this to the tool `npc_render` of `mcp/server.mjs`, or set the same in the Lab (`npm run dev`).

```json
{
  "subjects": [
    {
      "set": {
        "mode": "plaza",
        "time": "sunset"
      }
    }
  ],
  "views": [
    "street"
  ]
}
```
