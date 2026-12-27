#!/usr/bin/env node
// Pictures of people, for whoever improves them: an MCP server over stdio. See docs/mcp.md.
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { LabCamera } from './LabCamera.mjs';

const RENDERS = new URL('../renders/', import.meta.url);
const MOST_TILES = 24;
const VIEWS = ['front', 'threeQuarter', 'side', 'back', 'face', 'faceSide', 'hands', 'feet', 'wide', 'street'];

const camera = new LabCamera();
const server = new McpServer({ name: 'drusniel-npc-lab', version: '0.1.0' }, {
  instructions: 'Renders procedural NPCs with the Lab of this repository, in a browser without a window. npc_parameters says what can be set; npc_render pictures people, a line-up or a crowd; after editing the source, npc_again takes the same picture and shows it under the old one; npc_compare sets two variants side by side. Every call sees the source as it is on disk.'
});

const subject = z.object({
  label: z.string().max(60).optional().describe('Caption in the picture'),
  preset: z.string().optional().describe('A trade of the library, e.g. smith. npc_parameters lists them'),
  creature: z.string().optional().describe('An animal or monster instead of a person, e.g. wolf or drake. npc_parameters lists them'),
  npcId: z.string().max(80).optional().describe('Whose person: the same id is always the same person'),
  set: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional().describe('Parameters by id, e.g. {"race":"dwarf","face-nose":0.8,"clip":"walk","time":"sunset"}. mode is person, lineup or plaza')
});
const views = z.array(z.enum(VIEWS)).min(1).max(6).describe('Sides to picture. face and hands are close-ups of one person; wide and street suit a plaza');
const size = { width: z.number().int().min(160).max(1600).optional().describe('Pixels of one picture'), height: z.number().int().min(160).max(1200).optional() };
const file = z.string().regex(/^[a-z0-9][a-z0-9-]{0,60}$/u).describe('A file name without ending, kept in renders/');

let last = null;

const picture = (image, notes) => ({ content: [{ type: 'image', data: image, mimeType: 'image/jpeg' }, { type: 'text', text: notes.join('\n') }] });
const text = (value) => ({ content: [{ type: 'text', text: value }] });

async function shoot(shot) {
  if (shot.subjects.length * shot.views.length > MOST_TILES) throw new Error(`At most ${MOST_TILES} pictures at a time.`);
  const taken = await camera.call('photograph', shot);
  last = { shot, image: taken.image };
  return taken;
}

async function keep(name, bytes) {
  await mkdir(RENDERS, { recursive: true });
  const path = fileURLToPath(new URL(name, RENDERS));
  await writeFile(path, bytes);
  return path;
}

server.registerTool('npc_parameters', {
  title: 'What can be set', description: 'Lists every parameter with its range or options and its value for a person, and the trades of the library.',
  inputSchema: { subject: subject.optional(), tab: z.enum(['person', 'body', 'face', 'clothes', 'colour', 'motion', 'scene', 'check']).optional().describe('Only the parameters of one tab') }, annotations: { readOnlyHint: true }
}, async ({ subject: who = {}, tab }) => {
  const [all, presets, creatures] = [await camera.call('parameters', who), await camera.call('presets'), await camera.call('creatures')];
  const rows = all.filter((row) => !tab || row.tab === tab).map(({ id, label, allowed, value }) => `${id} = ${value}  (${label}: ${allowed})`);
  return text([...rows, ...(tab ? [] : ['', `presets: ${presets.map(({ id }) => id).join(', ')}`, `creatures: ${creatures.join(', ')}`])].join('\n'));
});

server.registerTool('npc_render', {
  title: 'Picture people', description: 'Renders one or more people, each from one or more sides, on one sheet. Leave subjects out for the person the Lab starts with.',
  inputSchema: { pass:z.enum(['shaded','clay','colour','roughness','normals','silhouette']).optional(), lock:z.boolean().optional(), subjects: z.array(subject).min(1).max(MOST_TILES).optional(), views: views.optional(), ...size, columns: z.number().int().min(1).max(8).optional(), save: file.optional() }, annotations: { readOnlyHint: true }
}, async ({ lock, pass, subjects = [{}], views: sides = ['front', 'face'], width = 420, height = 520, columns, save }) => {
  const { image, notes, manifest } = await shoot({ subjects, views: sides, width, height, columns, lock, pass });
  if (save) await keep(save + '.jpg.json', JSON.stringify(manifest,null,2));
  return picture(image, save ? [...notes, `Saved as ${await keep(`${save}.jpg`, Buffer.from(image, 'base64'))}`] : notes);
});

server.registerTool('npc_again', {
  title: 'The same picture after a change', description: 'Takes the last picture again and shows it under the old one. For after an edit of the source or the configuration.',
  inputSchema: {}, annotations: { readOnlyHint: true }
}, async () => {
  if (!last) throw new Error('Nothing was pictured yet. Use npc_render first.');
  const before = last.image;
  const { image, notes } = await shoot(last.shot);
  return picture(await camera.call('stack', before, image), notes);
});

server.registerTool('npc_compare', {
  title: 'Two variants side by side', description: 'Pictures the same person twice, with one set of parameters and with another, from the same sides.',
  inputSchema: { subject: subject.optional().describe('What both have in common'), a: subject.shape.set.describe('Parameters of the first'), b: subject.shape.set.describe('Parameters of the second'), views: views.optional(), ...size }, annotations: { readOnlyHint: true }
}, async ({ subject: common = {}, a = {}, b = {}, views: sides = ['front', 'face'], width = 420, height = 520 }) => {
  const variant = (label, set) => ({ ...common, label, set: { ...common.set, ...set } });
  const { image, notes } = await shoot({ subjects: [variant('A', a), variant('B', b)], views: sides, width, height, columns: sides.length * 2 });
  return picture(image, notes);
});

server.registerTool('npc_export', {
  title: 'Keep a person', description: 'Writes a person or a creature as a GLB with baked textures, expressions and all clips into renders/, opens the file again with the ordinary Three.js loader and shows what it sees, and gives a link that opens them in a Lab that runs.',
  inputSchema: { subject: subject.optional(), file, level: z.enum(['near', 'middle', 'far']).optional(), textureSize: z.union([z.literal(512), z.literal(1024), z.literal(2048), z.literal(4096)]).optional(), packing: z.enum(['none', 'short', 'meshopt']).optional().describe('short: KHR_mesh_quantization; meshopt: smallest, EXT_meshopt_compression'), webp: z.boolean().optional().describe('Pictures as WebP') }
}, async ({ subject: who = {}, file: name, level = 'near', textureSize = 1024, packing = 'none', webp = false }) => {
  const bytes = Buffer.from(await camera.call('model', who, level, textureSize, packing, webp), 'base64');
  const { image, clips, expressions, triangles } = await camera.call('readModel', bytes.toString('base64'));
  const link = new URL(await camera.call('shareLink', who));
  return { content: [{ type: 'image', data: image, mimeType: 'image/jpeg' }, { type: 'text', text: `Saved ${(bytes.length / 1e6).toFixed(1)} MB as ${await keep(`${name}.glb`, bytes)}\n${triangles} triangles, clips ${clips.join(', ')}${expressions.length ? `, expressions ${expressions.join(', ')}` : ''}\nIn the Lab (npm run dev): http://localhost:5173/${link.hash}` }] };
});

let closing = false;
async function close() {
  if (closing) return;
  closing = true;
  await camera.close();
  process.exit(0);
}
process.stdin.on('close', () => void close());
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => void close());

await server.connect(new StdioServerTransport());
