import { execFile } from 'node:child_process';
import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { build } from 'vite';

const execFileAsync = promisify(execFile);
const scriptDirectory = dirname(fileURLToPath(import.meta.url));
const repositoryRoot = resolve(scriptDirectory, '..');
const npmCommand = process.platform === 'win32'
  ? (process.env.ComSpec ?? 'cmd.exe')
  : 'npm';
const npmCommandPrefix = process.platform === 'win32'
  ? ['/d', '/s', '/c', 'npm.cmd']
  : [];
const temporaryRoot = await mkdtemp(join(tmpdir(), 'procedural-npc-package-'));

async function run(command, args, cwd) {
  try {
    return await execFileAsync(command, args, {
      cwd,
      maxBuffer: 10 * 1024 * 1024,
      windowsHide: true
    });
  } catch (error) {
    const stdout = typeof error?.stdout === 'string' ? error.stdout.trim() : '';
    const stderr = typeof error?.stderr === 'string' ? error.stderr.trim() : '';
    const details = [stdout, stderr].filter(Boolean).join('\n');
    throw new Error(`Command failed: ${command} ${args.join(' ')}${details ? `\n${details}` : ''}`);
  }
}

function runNpm(args, cwd) {
  return run(npmCommand, [...npmCommandPrefix, ...args], cwd);
}

try {
  const packDirectory = join(temporaryRoot, 'pack');
  const consumerDirectory = join(temporaryRoot, 'consumer');
  await mkdir(packDirectory, { recursive: true });
  await mkdir(consumerDirectory, { recursive: true });

  await runNpm(['pack', '--pack-destination', packDirectory], repositoryRoot);
  const filename = (await readdir(packDirectory)).find((name) => name.endsWith('.tgz'));
  if (filename === undefined) {
    throw new Error('npm pack did not produce a package tarball.');
  }

  const tarball = join(packDirectory, filename);
  await writeFile(
    join(consumerDirectory, 'package.json'),
    `${JSON.stringify({ private: true, type: 'module' }, null, 2)}\n`,
    'utf8'
  );
  await runNpm(
    ['install', '--ignore-scripts', '--no-audit', '--no-fund', '--no-package-lock', tarball],
    consumerDirectory
  );

  const consumerNodeModules = join(consumerDirectory, 'node_modules');
  const consumerThree = join(consumerNodeModules, 'three');
  await rm(consumerThree, { recursive: true, force: true });
  await cp(resolve(repositoryRoot, 'node_modules/three'), consumerThree, {
    recursive: true
  });

  const sourceTypes = resolve(repositoryRoot, 'node_modules/@types');
  const consumerTypes = join(consumerNodeModules, '@types');
  try {
    await readFile(resolve(sourceTypes, 'three/package.json'), 'utf8');
    await rm(consumerTypes, { recursive: true, force: true });
    await cp(sourceTypes, consumerTypes, {
      recursive: true
    });
  } catch {
    throw new Error('Local @types dependencies are required for the packed TypeScript consumer check.');
  }

  const smokeSource = `
import { CREATURE_KINDS, NPC_CLIPS, NpcMotion, buildNpcMesh, parseNpcRecipe, normalizeNpcRecipe, recipeOfResident, resolveNpc, serializeNpcRecipe } from '@drusniel/procedural-npc';
import { NPC_PRESETS, livestock, presetRecipe, townsfolk } from '@drusniel/procedural-npc/presets';
import { createNpc } from '@drusniel/procedural-npc/three';

if (NPC_PRESETS.length < 60) throw new Error('Presets are missing.');
const recipe = parseNpcRecipe(serializeNpcRecipe(normalizeNpcRecipe(presetRecipe('smith', 'smoke-1'))));
const portrait = normalizeNpcRecipe({ npcId: 'smoke-3', race: 'orc', revision: 3 });
const head = buildNpcMesh(resolveNpc(portrait), 'middle');
if (!head.position.every(Number.isFinite) || !head.charts.some(chart => chart.role === 'tusk')) throw new Error('Anatomical head is incomplete.');
const dna = resolveNpc(recipe);
const [near, middle, far] = ['near', 'middle', 'far'].map((level) => buildNpcMesh(dna, level).index.length);
if (!(near > middle && middle > far)) throw new Error('Levels of detail do not get lighter.');
if (!['walk','harvest','strike','buy','craft'].every(clip => NPC_CLIPS.includes(clip)) || !(new NpcMotion(dna).pace > 0)) throw new Error('Nobody moves.');
if (townsfolk('smoke', 'lumeshire', 5).length !== 5) throw new Error('The town is empty.');
if (recipeOfResident({ id: 7, sex: 'female', age: 40, identity: { ancestryId: 'dwarf' } }, 'stonehold')?.race !== 'dwarf') throw new Error('A resident is not known.');
const npc = createNpc(recipe, { level: 'far' });
npc.play({ clip: 'walk' });
npc.update(0.1);
if (npc.children.length === 0) throw new Error('The object is empty.');
npc.dispose();
const wolf = createNpc({ creatureId: 'smoke-2', kind: 'wolf' }, { level: 'far' });
wolf.play({ clip: 'run' });
wolf.update(0.1);
if (CREATURE_KINDS.length !== 11 || wolf.children.length === 0) throw new Error('The creatures are missing.');
wolf.dispose();
if (livestock('smoke', 'lumeshire', 3).length !== 3) throw new Error('The stables are empty.');
`;
  await writeFile(join(consumerDirectory, 'smoke.mjs'), smokeSource.trimStart(), 'utf8');
  await run(process.execPath, [join(consumerDirectory, 'smoke.mjs')], consumerDirectory);

  const typeSource = `
import { buildNpcMesh, normalizeNpcRecipe, resolveNpc, type NpcDna, type NpcMesh, type NpcRecipe } from '@drusniel/procedural-npc';
import { presetRecipe } from '@drusniel/procedural-npc/presets';
import { createNpc, createNpcBuilder, type CrowdLook, type CreatureObject, type NpcObject } from '@drusniel/procedural-npc/three';

const recipe: NpcRecipe = normalizeNpcRecipe({ npcId: 'a', race: 'goblin', revision: 3, overrides: { face: { nose: 0.9 } } });
const dna: NpcDna = resolveNpc(recipe);
export const mesh: NpcMesh = buildNpcMesh(dna, 'far');
export const npc: NpcObject = createNpc(presetRecipe('smith', 'b'));
export const ox: CreatureObject = createNpc({ creatureId: 'c', kind: 'ox' });
export const look: Promise<CrowdLook> = createNpcBuilder().look(recipe);
`;
  await writeFile(join(consumerDirectory, 'consumer.ts'), typeSource.trimStart(), 'utf8');
  await writeFile(
    join(consumerDirectory, 'tsconfig.json'),
    `${JSON.stringify({
      compilerOptions: {
        target: 'ES2022',
        module: 'NodeNext',
        moduleResolution: 'NodeNext',
        strict: true,
        noEmit: true,
        skipLibCheck: false
      },
      include: ['consumer.ts']
    }, null, 2)}\n`,
    'utf8'
  );
  await run(
    process.execPath,
    [resolve(repositoryRoot, 'node_modules/typescript/bin/tsc'), '--project', 'tsconfig.json'],
    consumerDirectory
  );

  // Nothing under public/ may travel with the code.
  const packaged = await readdir(join(consumerNodeModules, '@drusniel/procedural-npc'), {
    recursive: true
  });
  const assets = packaged.filter((name) => /\.(webp|png|jpe?g|exr|glb|ktx2)$/u.test(name));
  if (assets.length > 0) {
    throw new Error(`The package contains assets: ${assets.join(', ')}`);
  }

  const exampleDirectory = join(consumerDirectory, 'example');
  await cp(resolve(repositoryRoot, 'examples/three-crowd'), exampleDirectory, {
    recursive: true,
    filter: (source) => !source.includes('node_modules')
  });
  await run(
    process.execPath,
    [resolve(repositoryRoot, 'node_modules/typescript/bin/tsc'), '--project', 'tsconfig.json'],
    exampleDirectory
  );
  await build({ root: exampleDirectory, configFile: false, logLevel: 'error' });
  const bundled = await readdir(join(exampleDirectory, 'dist/assets'));
  if (!bundled.some((name) => name.startsWith('worker-'))) {
    throw new Error('The example was bundled without the worker.');
  }
  console.log('The packed package works in a separate project.');
} finally {
  await rm(temporaryRoot, { recursive: true, force: true });
}
