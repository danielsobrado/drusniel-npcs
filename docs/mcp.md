# Pictures over MCP

`mcp/server.mjs` lets an AI assistant see the people it is changing. It runs the Lab in a browser without a window, on a dev
server of its own, so every picture shows the source as it is on disk. Browser and server start with the first picture and
stop after five minutes without use.

It needs `npm install` here, and either Playwright's Chromium (`npx playwright-core install chromium`) or Google Chrome.

## Register

This repository has a `.mcp.json`. From a sibling project:

```json
{ "mcpServers": { "npc-lab": { "command": "node", "args": ["../drusniel-npcs/mcp/server.mjs"] } } }
```

## Tools

| Tool | What it does |
| --- | --- |
| `npc_parameters` | Every parameter with its range and value, the trades and the creatures |
| `npc_render` | One or more people or creatures (`{ "creature": "wolf" }`), from one or more sides, on one sheet. Also a line-up or a plaza |
| `npc_again` | The last picture once more, under the old one: for after an edit of the source |
| `npc_compare` | The same person with two sets of parameters |
| `npc_export` | A GLB in `renders/`, packed if wanted, pictured as the ordinary Three.js loader reads it, and a link to the Lab |

A round of work: `npc_render` the smith's `face`, edit `src/library/body/HeadShape.ts`, `npc_again`.

`npm run shoot -- picture.jpg '{"subjects":[{"preset":"smith"}],"views":["face"]}'` takes a picture without a client.
