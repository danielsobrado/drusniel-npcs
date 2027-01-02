import { existsSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

const ANIM_DIR = resolve(process.cwd(), '.tools/mesh2motion/static/assets/human/animations');
const OUT_FILE = resolve(process.cwd(), 'src/config/mesh2motion.generated.json');

/** Curated CC0 Mesh2Motion animations covering RPG social, work, combat, and stealth actions. */
const SELECTED = {
  cheer: 'cheer-two-arms.glb',
  clap: 'clapping.glb',
  bow: 'bow.glb',
  angry: 'angry.glb',
  confused: 'confused.glb',
  defend: 'defend.glb',
  dodgeLeft: 'dodge-left.glb',
  dodgeRight: 'dodge-right.glb',
  dodgeBack: 'dodge-back.glb',
  daggerStab: 'dagger-stab.glb',
  bowPull: 'bow-pull.glb',
  bowRelease: 'bow-release.glb',
  farmHarvest: 'farm-harvest.glb',
  farmWater: 'farm-watering.glb',
  fishingCast: 'fishing-cast.glb',
  fishingReel: 'fishing-reel.glb',
  dance: 'dance-simple.glb',
  drunkWalk: 'drunk-walk.glb',
  crouchIdle: 'crouch-idle.glb',
  crouchWalk: 'crouch-walk.glb'
};

/** Core body bones baked for compact bundle size (forearm twist & skirt bones are derived at sample time). */
const BONE_MAP = {
  pelvis: 'Hips',
  spine_01: 'Spine',
  spine_02: 'Spine1',
  spine_03: 'Spine2',
  neck_01: 'Neck',
  head: 'Head',
  clavicle_l: 'LeftShoulder',
  clavicle_r: 'RightShoulder',
  upperarm_l: 'LeftArm',
  upperarm_r: 'RightArm',
  lowerarm_l: 'LeftForeArm',
  lowerarm_r: 'RightForeArm',
  hand_l: 'LeftHand',
  hand_r: 'RightHand',
  thigh_l: 'LeftUpLeg',
  thigh_r: 'RightUpLeg',
  calf_l: 'LeftLeg',
  calf_r: 'RightLeg',
  foot_l: 'LeftFoot',
  foot_r: 'RightFoot',
  ball_l: 'LeftToeBase',
  ball_r: 'RightToeBase'
};

const qMul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]
];
const qConj = (q) => [-q[0], -q[1], -q[2], q[3]];
const qNorm = (q) => {
  const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1;
  const s = q[3] < 0 ? -1 : 1;
  return [(q[0] * s) / l, (q[1] * s) / l, (q[2] * s) / l, (q[3] * s) / l];
};
const qRotate = (q, v) => {
  const [qx, qy, qz, qw] = q;
  const [vx, vy, vz] = v;
  const tx = 2 * (qy * vz - qz * vy);
  const ty = 2 * (qz * vx - qx * vz);
  const tz = 2 * (qx * vy - qy * vx);
  return [
    vx + qw * tx + (qy * tz - qz * ty),
    vy + qw * ty + (qz * tx - qx * tz),
    vz + qw * tz + (qx * ty - qy * tx)
  ];
};
const axisAngleZ = (rad) => [0, 0, Math.sin(rad / 2), Math.cos(rad / 2)];
// Drusniel's rest pose has arms hanging at 38° off -Y (A-pose); Mesh2Motion rest-pose.glb is 90° horizontal (T-pose).
const A_TO_T = {
  LeftArm: axisAngleZ((52 * Math.PI) / 180),
  RightArm: axisAngleZ((-52 * Math.PI) / 180)
};
const qNlerp = (a, b, t) => {
  const dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3];
  const s = dot < 0 ? -1 : 1;
  return qNorm([
    a[0] * (1 - t) + b[0] * s * t,
    a[1] * (1 - t) + b[1] * s * t,
    a[2] * (1 - t) + b[2] * s * t,
    a[3] * (1 - t) + b[3] * s * t
  ]);
};

function sampleChannel(times, values, stride, t) {
  const n = times.length;
  if (n === 0) return null;
  if (n === 1 || t <= times[0]) return Array.from(values.subarray(0, stride));
  if (t >= times[n - 1]) return Array.from(values.subarray((n - 1) * stride, n * stride));
  let lo = 0;
  let hi = n - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid] <= t) lo = mid;
    else hi = mid;
  }
  const span = times[hi] - times[lo];
  const u = span > 1e-6 ? (t - times[lo]) / span : 0;
  if (stride === 4) {
    return qNlerp(
      values.subarray(lo * 4, lo * 4 + 4),
      values.subarray(hi * 4, hi * 4 + 4),
      u
    );
  }
  const out = [];
  for (let k = 0; k < stride; k += 1) {
    out.push(values[lo * stride + k] * (1 - u) + values[hi * stride + k] * u);
  }
  return out;
}

/** Computes world-space rest quaternion for every node in a glTF document. */
function buildRestFrames(doc) {
  const local = new Map();
  const parent = new Map();
  for (const node of doc.getRoot().listNodes()) {
    const name = node.getName();
    local.set(name, qNorm(node.getRotation()));
    for (const child of node.listChildren()) parent.set(child.getName(), name);
  }
  const world = new Map();
  const resolveWorld = (name) => {
    if (world.has(name)) return world.get(name);
    const l = local.get(name) ?? [0, 0, 0, 1];
    const p = parent.get(name);
    const w = p ? qNorm(qMul(resolveWorld(p), l)) : l;
    world.set(name, w);
    return w;
  };
  for (const name of local.keys()) resolveWorld(name);
  const pelvisNode = doc.getRoot().listNodes().find((n) => n.getName() === 'pelvis');
  const pelvisWorld = pelvisNode ? pelvisNode.getWorldMatrix() : null;
  const sourceHipHeight = pelvisWorld ? Math.abs(pelvisWorld[13]) || 0.917 : 0.917;
  const pelvisRestLocal = pelvisNode ? Array.from(pelvisNode.getTranslation()) : [0, 0, 0.917];
  const pelvisParent = parent.get('pelvis');
  const pelvisParentWorldRot = pelvisParent ? resolveWorld(pelvisParent) : [0, 0, 0, 1];
  return { local, world, sourceHipHeight, pelvisRestLocal, pelvisParentWorldRot };
}

await MeshoptDecoder.ready;
const io = new NodeIO()
  .registerExtensions([EXTMeshoptCompression])
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

const restPath = resolve(ANIM_DIR, 'rest-pose.glb');
if (!existsSync(restPath)) {
  console.error(`Mesh2Motion assets not found at ${ANIM_DIR}. Run npm run mesh2motion first.`);
  process.exit(1);
}

const restDoc = await io.read(restPath);
const rest = buildRestFrames(restDoc);

const SAMPLES = 16;
const round3 = (n) => Math.round(n * 1000) / 1000;
const clips = {};

for (const [id, file] of Object.entries(SELECTED)) {
  const path = resolve(ANIM_DIR, file);
  if (!existsSync(path)) {
    console.warn(`Skipping missing clip ${file}`);
    continue;
  }
  const doc = await io.read(path);
  const anim = doc.getRoot().listAnimations()[0];
  if (!anim) continue;

  const rotChannels = new Map();
  let hipChannel = null;
  let duration = 0;

  for (const ch of anim.listChannels()) {
    const nodeName = ch.getTargetNode()?.getName();
    const prop = ch.getTargetPath();
    const sampler = ch.getSampler();
    const input = sampler?.getInput()?.getArray();
    const output = sampler?.getOutput()?.getArray();
    if (!nodeName || !input || !output || input.length === 0) continue;
    duration = Math.max(duration, input[input.length - 1]);
    if (prop === 'rotation' && BONE_MAP[nodeName]) {
      rotChannels.set(nodeName, { times: input, values: output });
    } else if (prop === 'translation' && nodeName === 'pelvis') {
      hipChannel = { times: input, values: output };
    }
  }

  const tracks = {};
  for (const [srcBone, dstBone] of Object.entries(BONE_MAP)) {
    const ch = rotChannels.get(srcBone);
    if (!ch) continue;
    const wRest = rest.world.get(srcBone) ?? [0, 0, 0, 1];
    const lRestInv = qConj(rest.local.get(srcBone) ?? [0, 0, 0, 1]);
    const wRestInv = qConj(wRest);
    const samples = [];
    let moved = false;
    for (let s = 0; s < SAMPLES; s += 1) {
      const t = (s / (SAMPLES - 1)) * duration;
      const qAnim = sampleChannel(ch.times, ch.values, 4, t);
      // Conjugate local delta from Mesh2Motion bone frame into Drusniel world-aligned identity rest frame,
      // and apply T-pose -> A-pose offset on LeftArm / RightArm.
      const qDelta = qMul(lRestInv, qAnim);
      const qWorld = qMul(qMul(wRest, qDelta), wRestInv);
      const qDst = qNorm(A_TO_T[dstBone] ? qMul(qWorld, A_TO_T[dstBone]) : qWorld);
      if (Math.abs(qDst[3]) < 0.9995) moved = true;
      samples.push(round3(qDst[0]), round3(qDst[1]), round3(qDst[2]), round3(qDst[3]));
    }
    if (moved) tracks[dstBone] = samples;
  }

  let hip;
  if (hipChannel) {
    const restP = rest.pelvisRestLocal;
    const t0 = sampleChannel(hipChannel.times, hipChannel.values, 3, 0);
    const w0 = qRotate(rest.pelvisParentWorldRot, [t0[0] - restP[0], t0[1] - restP[1], t0[2] - restP[2]]);
    hip = [];
    for (let s = 0; s < SAMPLES; s += 1) {
      const t = (s / (SAMPLES - 1)) * duration;
      const p = sampleChannel(hipChannel.times, hipChannel.values, 3, t);
      const w = qRotate(rest.pelvisParentWorldRot, [p[0] - restP[0], p[1] - restP[1], p[2] - restP[2]]);
      // Keep X/Z centered at t=0 so clips play in place; preserve true Y height drop relative to standing rest-pose.
      hip.push(
        round3((w[0] - w0[0]) / rest.sourceHipHeight),
        round3(w[1] / rest.sourceHipHeight),
        round3((w[2] - w0[2]) / rest.sourceHipHeight)
      );
    }
  }

  clips[id] = { duration: round3(duration), samples: SAMPLES, tracks, ...(hip ? { hip } : {}) };
}

const payload = {
  license: 'CC0-1.0 (Mesh2Motion)',
  clips
};
const json = JSON.stringify(payload);
writeFileSync(OUT_FILE, json);
console.log(`Baked ${Object.keys(clips).length} Mesh2Motion CC0 clips into ${OUT_FILE} (${(json.length / 1024).toFixed(1)} KiB).`);
