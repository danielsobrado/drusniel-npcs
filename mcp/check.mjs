// Talks to the MCP server as a client would: npm run mcp:check
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const client = new Client({ name: 'check', version: '0' });
await client.connect(new StdioClientTransport({ command: process.execPath, args: [fileURLToPath(new URL('server.mjs', import.meta.url))] }));
const call = async (name, args = {}) => {
  const started = performance.now();
  const { content, isError } = await client.callTool({ name, arguments: args }, undefined, { timeout: 120_000 });
  const words = content.map((part) => (part.type === 'image' ? `[picture, ${Math.round(part.data.length / 1365)} KB]` : part.text)).join('\n');
  console.log(`\n${name} (${Math.round(performance.now() - started)} ms)${isError ? ' ERROR' : ''}\n${words.slice(0, 700)}`);
  return { isError: isError === true, content };
};
let failed = false;
const expect = (truth, what) => { if (!truth) { failed = true; console.log(`FAILED: ${what}`); } };
try {
  console.log((await client.listTools()).tools.map(({ name }) => name).join(', '));
  expect(!(await call('npc_parameters', { tab: 'face' })).isError, 'parameters');
  expect((await call('npc_render', { subjects: [{ preset: 'smith' }], views: ['front'], width: 240, height: 320 })).content[0]?.type === 'image', 'a picture');
  expect((await call('npc_again')).content[0]?.type === 'image', 'the picture again');
  expect((await call('npc_compare', { a: { 'face-nose': 0 }, b: { 'face-nose': 1 }, views: ['faceSide'], width: 240, height: 240 })).content[0]?.type === 'image', 'a comparison');
  expect((await call('npc_render', { subjects: [{ set: { 'face-nose': 9 } }] })).isError, 'a value out of range is refused');
  expect((await call('npc_render', { subjects: [{ preset: 'nobody' }] })).isError, 'an unknown trade is refused');
  expect(!(await call('npc_export', { file: 'check', textureSize: 512 })).isError, 'a model');
  expect((await call('npc_render', { subjects: [{ creature: 'wolf' }], views: ['side'], width: 320, height: 240 })).content[0]?.type === 'image', 'a creature');
  expect(!(await call('npc_export', { subject: { creature: 'drake' }, file: 'check-packed', textureSize: 512, packing: 'meshopt', webp: true })).isError, 'a packed creature');
} finally {
  await client.close();
}
process.exit(failed ? 1 : 0);
