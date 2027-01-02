/**
 * SkinTokens (VAST AI Research / TokenRig) skinning audit & local RTX oracle runner.
 *
 * Default mode (zero external setup):
 *   Audits procedural humans, non-biped races (rakhnid, serpent), and creatures (horse, wolf, drake, wyvern)
 *   using SkinTokens' four geometric GRPO metrics (smoothness, bleedRate, sparsity, coverage), measures
 *   improvement from `refineSkinWeights`, and verifies FSQ Uint8 weight packing error.
 *
 * Local RTX 4080 neural oracle mode (requires local clone of https://github.com/VAST-AI-Research/SkinTokens):
 *   SKINTOKENS_DIR=C:\path\to\SkinTokens npm run check:skintokens -- --oracle <exported.glb>
 *   Runs `demo.py --input <in.glb> --output <out.glb> --use_skeleton --use_transfer` and reports per-bone
 *   L1 skin-weight divergence against our procedural rig.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { createServer } from 'vite';

const args = process.argv.slice(2);
const oracleIdx = args.indexOf('--oracle');
const oracleGlb = oracleIdx >= 0 ? args[oracleIdx + 1] : undefined;

async function runOracle(inputGlb) {
  const skinTokensDir = process.env.SKINTOKENS_DIR;
  if (!skinTokensDir || !existsSync(skinTokensDir)) {
    console.error('Set SKINTOKENS_DIR to your local VAST-AI-Research/SkinTokens checkout to run --oracle.');
    process.exit(1);
  }
  const py = existsSync(resolve(skinTokensDir, '.venv/Scripts/python.exe'))
    ? resolve(skinTokensDir, '.venv/Scripts/python.exe')
    : existsSync(resolve(skinTokensDir, '.venv/bin/python'))
      ? resolve(skinTokensDir, '.venv/bin/python')
      : 'python';
  const outDir = resolve('renders/skintokens');
  mkdirSync(outDir, { recursive: true });
  const outGlb = resolve(outDir, `${basename(inputGlb, '.glb')}.skintokens.glb`);
  console.log(`Running SkinTokens neural oracle on ${inputGlb} -> ${outGlb} ...`);
  execFileSync(py, ['demo.py', '--input', resolve(inputGlb), '--output', outGlb, '--use_skeleton', '--use_transfer'], {
    cwd: skinTokensDir,
    stdio: 'inherit'
  });

  const io = new NodeIO();
  const [docA, docB] = await Promise.all([io.read(resolve(inputGlb)), io.read(outGlb)]);
  const primA = docA.getRoot().listMeshes()[0]?.listPrimitives()[0];
  const primB = docB.getRoot().listMeshes()[0]?.listPrimitives()[0];
  const jA = primA?.getAttribute('JOINTS_0')?.getArray();
  const wA = primA?.getAttribute('WEIGHTS_0')?.getArray();
  const jB = primB?.getAttribute('JOINTS_0')?.getArray();
  const wB = primB?.getAttribute('WEIGHTS_0')?.getArray();
  if (!jA || !wA || !jB || !wB) throw new Error('Missing JOINTS_0 or WEIGHTS_0 in one of the GLBs.');

  const verts = Math.min(wA.length, wB.length) / 4;
  const acc = new Map();
  let l1Sum = 0, maxL1 = 0;
  for (let v = 0; v < verts; v += 1) {
    acc.clear();
    const base = v * 4;
    for (let k = 0; k < 4; k += 1) {
      if (wA[base + k] > 0) acc.set(jA[base + k], (acc.get(jA[base + k]) ?? 0) + wA[base + k]);
      if (wB[base + k] > 0) acc.set(jB[base + k], (acc.get(jB[base + k]) ?? 0) - wB[base + k]);
    }
    let l1 = 0;
    for (const d of acc.values()) l1 += Math.abs(d);
    l1Sum += l1;
    if (l1 > maxL1) maxL1 = l1;
  }
  console.log(`Oracle L1 divergence (${verts} verts): mean=${(l1Sum / verts).toFixed(4)} max=${maxL1.toFixed(4)}`);
}

if (oracleGlb) {
  await runOracle(oracleGlb);
  process.exit(0);
}

const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true } });
try {
  const lib = await server.ssrLoadModule('/src/library/index.ts');
  const fixtures = [
    { name: 'human-smith', recipe: { npcId: 'st-smith', race: 'human', context: { profession: 'smith' } } },
    { name: 'dwarf-warden', recipe: { npcId: 'st-dwarf', race: 'dwarf', context: { profession: 'deep-warden' } } },
    { name: 'rakhnid', recipe: { npcId: 'st-rakhnid', race: 'rakhnid' } },
    { name: 'serpent', recipe: { npcId: 'st-serpent', race: 'serpent' } },
    { name: 'horse', recipe: { creatureId: 'st-horse', kind: 'horse' } },
    { name: 'wolf', recipe: { creatureId: 'st-wolf', kind: 'wolf' } },
    { name: 'drake', recipe: { creatureId: 'st-drake', kind: 'drake' } },
    { name: 'wyvern', recipe: { creatureId: 'st-wyvern', kind: 'wyvern' } }
  ];

  console.log('Fixture        | Base Score | Refined | Smooth (base->ref) | Bleed% | FSQ MaxErr');
  console.log('---------------+------------+---------+--------------------+--------+-----------');
  for (const { name, recipe } of fixtures) {
    const dna = lib.resolveBeing(recipe);
    const { rig } = lib.skeletonOf(dna);
    const mesh = lib.buildMesh(dna, 'near');
    const refined = lib.refineSkinWeights(mesh, rig);
    const baseAudit = lib.auditSkinning(mesh, rig);
    const refAudit = lib.auditSkinning(refined, rig);
    const unpacked = lib.unpackSkinWeights(lib.packSkinWeights(refined.skinWeight));
    let maxErr = 0;
    for (let i = 0; i < unpacked.length; i += 1) maxErr = Math.max(maxErr, Math.abs(unpacked[i] - refined.skinWeight[i]));
    console.log(
      `${name.padEnd(14)} | ${String(baseAudit.score).padStart(10)} | ${String(refAudit.score).padStart(7)} | ` +
      `${baseAudit.smoothness.toFixed(4)} -> ${refAudit.smoothness.toFixed(4)}   | ${(refAudit.bleedRate * 100).toFixed(2).padStart(5)}% | ${maxErr.toFixed(4)}`
    );
  }
} finally {
  await server.close();
}
