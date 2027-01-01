/**
 * The reference pictures of this version: screenshots/<minor version>/<scene>.jpg, each with a <scene>.md that says how to
 * take it again. Scenes are the rows of screenshots/scenes.json; `npm run screenshots -- scene...` takes only those.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { LabCamera } from '../mcp/LabCamera.mjs';
const ROOT = fileURLToPath(new URL('../', import.meta.url)), at = (path) => `${ROOT}/${path}`;
const SIZE = { width: 1920, height: 1080 };
const scenes = JSON.parse(readFileSync(at('screenshots/scenes.json'), 'utf8'));
const wanted = process.argv.slice(2).length > 0 ? process.argv.slice(2) : Object.keys(scenes);
const unknown = wanted.filter((id) => !scenes[id]);
if (unknown.length > 0) throw new Error(`No such scenes: ${unknown.join(', ')}`);
// The version the README tells of; patch versions share a folder.
const version = /^## V(\d+\.\d+)/mu.exec(readFileSync(at('README.md'), 'utf8'))?.[1] ?? JSON.parse(readFileSync(at('package.json'), 'utf8')).version.split('.').slice(0, 2).join('.');
const git = (...words) => execFileSync('git', words, { cwd: ROOT, encoding: 'utf8' }).trim();
const commit = `${git('rev-parse', '--short=9', 'HEAD')}${git('status', '--porcelain', '--', 'src', 'config') ? ' with changes not yet committed' : ''}`;
const folder = at(`screenshots/${version}`);

const guide = (id, { shows, shot }, byHand) => `# ${id}

![${shows}](${id}.jpg)

${shows}.

Version ${version}, commit ${commit}, ${SIZE.width} × ${SIZE.height}, drawn by ${DRAWN_BY}.

Take it again:

\`\`\`sh
npm run screenshots -- ${id}
\`\`\`

By hand: ${byHand}

\`\`\`json
${JSON.stringify(shot, null, 2)}
\`\`\`
`;

const DRAWN_BY = 'WebGPU, as the Lab starts';
const BY_HAND = 'give this to the tool `npc_render` of `mcp/server.mjs`, or set the same in the Lab (`npm run dev`).';
const camera = new LabCamera();
/** Every picture fills the same frame, however many people stand in it. */
const take = async ({ subjects, views, columns = subjects.length * views.length }) => {
  const rows = Math.ceil(subjects.length * views.length / columns);
  const { image } = await camera.call('photograph', { subjects, views, columns, width: Math.floor(SIZE.width / columns), height: Math.floor(SIZE.height / rows) });
  return Buffer.from(image, 'base64');
};
const close = () => camera.close();

mkdirSync(folder, { recursive: true });
const failed = [];
try {
  for (const id of wanted) {
    try {
      writeFileSync(`${folder}/${id}.jpg`, await take(scenes[id].shot));
      writeFileSync(`${folder}/${id}.md`, guide(id, scenes[id], BY_HAND));
      console.log('took', id);
    } catch (error) { failed.push(id); console.error('FAILED', id, error.message.split('\n')[0]); }
  }
} finally { await close(); }
if (failed.length > 0) process.exitCode = 1;
