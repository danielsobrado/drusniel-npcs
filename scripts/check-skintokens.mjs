/**
 * SkinTokens (VAST AI Research / TokenRig) skinning audit & local RTX oracle runner.
 *
 * Default mode (zero external setup):
 *   Audits procedural humans, non-biped races (rakhnid, serpent), and creatures (horse, wolf, drake, wyvern)
 *   using SkinTokens' four geometric GRPO metrics (smoothness, bleedRate, sparsity, coverage), measures
 *   improvement from `refineSkinWeights`, and verifies FSQ Uint8 weight packing error.
 *
 * Local RTX 4080 neural oracle mode (requires local clone of https://github.com/VAST-AI-Research/SkinTokens):
 *   $env:SKINTOKENS_DIR="f:\Development\SkinTokens"
 *   npm run check:skintokens -- --oracle human-smith        # exports procedural GLB + runs SkinTokens
 *   npm run check:skintokens -- --oracle path\to\model.glb  # runs SkinTokens on an existing GLB
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync } from 'node:fs';
import { basename, resolve } from 'node:path';
import { Document, NodeIO } from '@gltf-transform/core';
import { createServer } from 'vite';

const FIXTURES = {
  'human-smith': { npcId: 'st-smith', race: 'human', context: { profession: 'smith' } },
  'dwarf-warden': { npcId: 'st-dwarf', race: 'dwarf', context: { profession: 'deep-warden' } },
  rakhnid: { npcId: 'st-rakhnid', race: 'rakhnid' },
  serpent: { npcId: 'st-serpent', race: 'serpent' },
  horse: { creatureId: 'st-horse', kind: 'horse' },
  wolf: { creatureId: 'st-wolf', kind: 'wolf' },
  drake: { creatureId: 'st-drake', kind: 'drake' },
  wyvern: { creatureId: 'st-wyvern', kind: 'wyvern' }
};

async function exportRiggedGlb(lib, recipe, outPath, level = 'middle') {
  const dna = lib.resolveBeing(recipe);
  const { rig, joints } = lib.skeletonOf(dna);
  const mesh = lib.buildMesh(dna, level);

  const doc = new Document();
  const buf = doc.createBuffer();
  const scene = doc.createScene('Scene');

  const levelBones = rig.levels[level];
  const fullToLocal = new Map(levelBones.map((b, i) => [b, i]));
  const nearestParent = (fullIdx) => {
    let p = rig.parents[fullIdx];
    while (p >= 0 && !fullToLocal.has(p)) p = rig.parents[p];
    return p;
  };
  const jointNodes = levelBones.map((fullIdx) => {
    const node = doc.createNode(rig.names[fullIdx]);
    const p = joints[fullIdx];
    const parentFull = nearestParent(fullIdx);
    if (parentFull >= 0) {
      const pp = joints[parentFull];
      node.setTranslation([p[0] - pp[0], p[1] - pp[1], p[2] - pp[2]]);
    } else {
      node.setTranslation([p[0], p[1], p[2]]);
    }
    return node;
  });

  const rootJoints = [];
  levelBones.forEach((fullIdx, localIdx) => {
    const parentFull = nearestParent(fullIdx);
    const parentLocal = fullToLocal.get(parentFull);
    if (parentLocal !== undefined) jointNodes[parentLocal].addChild(jointNodes[localIdx]);
    else rootJoints.push(jointNodes[localIdx]);
  });

  const ibm = new Float32Array(levelBones.length * 16);
  levelBones.forEach((fullIdx, localIdx) => {
    const p = joints[fullIdx];
    const o = localIdx * 16;
    ibm[o] = 1; ibm[o + 5] = 1; ibm[o + 10] = 1; ibm[o + 15] = 1;
    ibm[o + 12] = -p[0]; ibm[o + 13] = -p[1]; ibm[o + 14] = -p[2];
  });

  const skin = doc.createSkin('Skin');
  jointNodes.forEach((n) => skin.addJoint(n));
  skin.setInverseBindMatrices(doc.createAccessor().setType('MAT4').setArray(ibm).setBuffer(buf));

  const prim = doc.createPrimitive()
    .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(mesh.position)).setBuffer(buf))
    .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(new Float32Array(mesh.normal)).setBuffer(buf))
    .setAttribute('JOINTS_0', doc.createAccessor().setType('VEC4').setArray(new Uint16Array(mesh.skinIndex)).setBuffer(buf))
    .setAttribute('WEIGHTS_0', doc.createAccessor().setType('VEC4').setArray(new Float32Array(mesh.skinWeight)).setBuffer(buf))
    .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint32Array(mesh.index)).setBuffer(buf));

  const gltfMesh = doc.createMesh('Character').addPrimitive(prim);
  const meshNode = doc.createNode('Character').setMesh(gltfMesh).setSkin(skin);
  scene.addChild(meshNode);
  rootJoints.forEach((r) => scene.addChild(r));

  const io = new NodeIO();
  await io.write(outPath, doc);
  return { levelBones, rig };
}

async function runOracle(target, lib) {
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

  let inputGlb = target;
  if (FIXTURES[target]) {
    inputGlb = resolve(outDir, `${target}.input.glb`);
    console.log(`Exporting procedural rigged GLB: ${inputGlb}`);
    await exportRiggedGlb(lib, FIXTURES[target], inputGlb, 'middle');
  }

  const outGlb = resolve(outDir, `${basename(inputGlb, '.glb')}.skintokens.glb`);
  if (!args.includes('--reuse') || !existsSync(outGlb)) {
    console.log(`Running SkinTokens neural oracle on ${inputGlb} -> ${outGlb} ...`);
    execFileSync(py, ['demo.py', '--input', resolve(inputGlb), '--output', outGlb, '--use_skeleton'], {
      cwd: skinTokensDir,
      stdio: 'inherit'
    });
  }

  const io = new NodeIO();
  const [docA, docB] = await Promise.all([io.read(resolve(inputGlb)), io.read(outGlb)]);
  const primA = docA.getRoot().listMeshes()[0]?.listPrimitives()[0];
  const primB = docB.getRoot().listMeshes()[0]?.listPrimitives()[0];
  const skinA = docA.getRoot().listSkins()[0];
  const skinB = docB.getRoot().listSkins()[0];
  const jointsA = skinA?.listJoints().map((n) => ({ name: n.getName(), pos: n.getWorldTranslation() })) ?? [];
  const jointsB = skinB?.listJoints().map((n) => ({ name: n.getName(), pos: n.getWorldTranslation() })) ?? [];
  const posA = primA?.getAttribute('POSITION')?.getArray();
  const posB = primB?.getAttribute('POSITION')?.getArray();
  const jA = primA?.getAttribute('JOINTS_0')?.getArray();
  const wA = primA?.getAttribute('WEIGHTS_0')?.getArray();
  const jB = primB?.getAttribute('JOINTS_0')?.getArray();
  const wB = primB?.getAttribute('WEIGHTS_0')?.getArray();
  if (!posA || !posB || !jA || !wA || !jB || !wB) throw new Error('Missing POSITION/JOINTS_0/WEIGHTS_0 in one of the GLBs.');

  // Normalize both joint sets to their bounding box so scale/center differences from Blender export align cleanly.
  const normBounds = (arr) => {
    const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < arr.length; i += 3) {
      for (let k = 0; k < 3; k += 1) {
        min[k] = Math.min(min[k], arr[i + k]);
        max[k] = Math.max(max[k], arr[i + k]);
      }
    }
    const center = min.map((m, k) => (m + max[k]) / 2);
    const scale = Math.max(max[0] - min[0], max[1] - min[1], max[2] - min[2], 1e-6);
    return { center, scale };
  };
  const bA = normBounds(posA), bB = normBounds(posB);
  const toNorm = (p, b) => [(p[0] - b.center[0]) / b.scale, (p[1] - b.center[1]) / b.scale, (p[2] - b.center[2]) / b.scale];
  const nJointsA = jointsA.map((j) => ({ name: j.name, p: toNorm(j.pos, bA) }));
  const nJointsB = jointsB.map((j) => ({ name: j.name, p: toNorm(j.pos, bB) }));

  // Map each SkinTokens bone_k to its nearest procedural joint in normalized space.
  const mapBtoA = nJointsB.map((jb) => {
    let best = jointsA[0]?.name ?? jb.name, bestD = Infinity;
    for (const ja of nJointsA) {
      const d = Math.hypot(jb.p[0] - ja.p[0], jb.p[1] - ja.p[1], jb.p[2] - ja.p[2]);
      if (d < bestD) { bestD = d; best = ja.name; }
    }
    return best;
  });

  // Match each procedural vertex to its nearest vertex in the SkinTokens exported mesh (Blender may reorder vertices).
  const nVertsA = posA.length / 3;
  const nVertsB = posB.length / 3;
  const cell = 0.04;
  const grid = new Map();
  const keyOf = (x, y, z) => `${Math.floor(x / cell)},${Math.floor(y / cell)},${Math.floor(z / cell)}`;
  const normB = new Float32Array(nVertsB * 3);
  for (let i = 0; i < nVertsB; i += 1) {
    const p = toNorm([posB[i * 3], posB[i * 3 + 1], posB[i * 3 + 2]], bB);
    normB[i * 3] = p[0]; normB[i * 3 + 1] = p[1]; normB[i * 3 + 2] = p[2];
    const k = keyOf(p[0], p[1], p[2]);
    let list = grid.get(k);
    if (!list) grid.set(k, list = []);
    list.push(i);
  }

  const acc = new Map();
  const byBone = new Map();
  let l1Sum = 0, maxL1 = 0, matched = 0;
  for (let v = 0; v < nVertsA; v += 1) {
    const p = toNorm([posA[v * 3], posA[v * 3 + 1], posA[v * 3 + 2]], bA);
    const cx = Math.floor(p[0] / cell), cy = Math.floor(p[1] / cell), cz = Math.floor(p[2] / cell);
    let vb = -1, bestD = Infinity;
    for (let dx = -1; dx <= 1; dx += 1) for (let dy = -1; dy <= 1; dy += 1) for (let dz = -1; dz <= 1; dz += 1) {
      const list = grid.get(`${cx + dx},${cy + dy},${cz + dz}`);
      if (!list) continue;
      for (const cand of list) {
        const d = (normB[cand * 3] - p[0]) ** 2 + (normB[cand * 3 + 1] - p[1]) ** 2 + (normB[cand * 3 + 2] - p[2]) ** 2;
        if (d < bestD) { bestD = d; vb = cand; }
      }
    }
    if (vb < 0) continue;
    matched += 1;
    acc.clear();
    const baseA = v * 4, baseB = vb * 4;
    for (let k = 0; k < 4; k += 1) {
      if (wA[baseA + k] > 0) {
        const name = jointsA[jA[baseA + k]]?.name ?? String(jA[baseA + k]);
        acc.set(name, (acc.get(name) ?? 0) + wA[baseA + k]);
      }
      if (wB[baseB + k] > 0) {
        const name = mapBtoA[jB[baseB + k]] ?? String(jB[baseB + k]);
        acc.set(name, (acc.get(name) ?? 0) - wB[baseB + k]);
      }
    }
    let l1 = 0;
    for (const [name, d] of acc) {
      const ad = Math.abs(d);
      l1 += ad;
      byBone.set(name, (byBone.get(name) ?? 0) + ad);
    }
    l1Sum += l1;
    if (l1 > maxL1) maxL1 = l1;
  }
  const topBones = [...byBone].sort((a, b) => b[1] - a[1]).slice(0, 8);
  console.log(`\nOracle spatial L1 divergence (${matched}/${nVertsA} verts matched, ${jointsA.length} vs ${jointsB.length} joints):`);
  console.log(`  mean L1 = ${(l1Sum / Math.max(1, matched)).toFixed(4)}   max L1 = ${maxL1.toFixed(4)}`);
  console.log('  Top diverging bones (mean L1 contribution):');
  for (const [name, total] of topBones) {
    console.log(`    - ${name.padEnd(18)} ${(total / Math.max(1, matched)).toFixed(4)}`);
  }
}

const args = process.argv.slice(2);
const oracleIdx = args.indexOf('--oracle');
const oracleTarget = oracleIdx >= 0 ? args[oracleIdx + 1] : undefined;

const server = await createServer({ configFile: false, server: { middlewareMode: true, hmr: false, watch: null }, optimizeDeps: { noDiscovery: true } });
try {
  const lib = await server.ssrLoadModule('/src/library/index.ts');
  if (oracleTarget) {
    await runOracle(oracleTarget, lib);
  } else {
    console.log('Fixture        | Base Score | Refined | Smooth (base->ref) | Bleed% | FSQ MaxErr');
    console.log('---------------+------------+---------+--------------------+--------+-----------');
    for (const [name, recipe] of Object.entries(FIXTURES)) {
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
  }
} finally {
  await server.close();
}
