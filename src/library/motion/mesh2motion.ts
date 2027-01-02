import mesh2motionData from '../../config/mesh2motion.generated.json';
import { HUMANOID, NPC_BONES } from '../rig/bones';
import { swingTwist } from '../rig/swingTwist';
import { axisAngle, clamp, conjugate, multiply, nlerp, type Quat, type Vec3 } from '../vec';
import type { NpcPose } from './solve';

const IDENTITY: Quat = [0, 0, 0, 1];
const X_AXIS: Vec3 = [1, 0, 0];

/**
 * Canonical mapping from Mesh2Motion's 66-bone MIT/CC0 humanoid skeleton
 * to Drusniel's 55-bone `HUMANOID` rig.
 */
export const MESH2MOTION_BONE_MAP: Readonly<Record<string, string>> = {
  root: 'Root',
  pelvis: 'Hips',
  hips: 'Hips',
  spine_01: 'Spine',
  spine_02: 'Spine1',
  spine_03: 'Spine2',
  neck_01: 'Neck',
  neck: 'Neck',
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
  ball_r: 'RightToeBase',
  thumb_01_l: 'LeftHandThumb1',
  thumb_02_l: 'LeftHandThumb2',
  index_01_l: 'LeftHandIndex1',
  index_02_l: 'LeftHandIndex2',
  middle_01_l: 'LeftHandMiddle1',
  middle_02_l: 'LeftHandMiddle2',
  ring_01_l: 'LeftHandRing1',
  ring_02_l: 'LeftHandRing2',
  pinky_01_l: 'LeftHandPinky1',
  pinky_02_l: 'LeftHandPinky2',
  thumb_01_r: 'RightHandThumb1',
  thumb_02_r: 'RightHandThumb2',
  index_01_r: 'RightHandIndex1',
  index_02_r: 'RightHandIndex2',
  middle_01_r: 'RightHandMiddle1',
  middle_02_r: 'RightHandMiddle2',
  ring_01_r: 'RightHandRing1',
  ring_02_r: 'RightHandRing2',
  pinky_01_r: 'RightHandPinky1',
  pinky_02_r: 'RightHandPinky2'
};

/** Normalizes a Mesh2Motion / Blender / Mixamo bone name and maps it to a `HUMANOID` bone name, or `null`. */
export function mapMesh2MotionBone(rawName: string): string | null {
  const clean = rawName.replace(/^(DEF-|ORG-|MCH-|mixamorig:?)/i, '').trim();
  if (NPC_BONES.includes(clean)) return clean;
  const lower = clean.toLowerCase();
  return MESH2MOTION_BONE_MAP[lower] ?? null;
}

export interface RawBoneTrack {
  readonly bone: string;
  readonly property: 'quaternion' | 'position';
  readonly times: Float32Array;
  readonly values: Float32Array;
}

export interface RetargetOptions {
  /** Target character leg/hip height in metres (default 0.92). */
  readonly targetHipHeight?: number;
  /** Source Mesh2Motion rig hip height in metres (default 0.95). */
  readonly sourceHipHeight?: number;
  /** Optional per-bone rest rotation delta `qTargetRest^-1 ⊗ qSourceRest` for bind-pose compensation. */
  readonly restDeltas?: Readonly<Record<string, Quat>>;
}

export interface RetargetedQuatTrack {
  readonly boneIndex: number;
  readonly boneName: string;
  readonly times: Float32Array;
  readonly values: Float32Array;
}

export interface RetargetedClip {
  readonly name: string;
  readonly duration: number;
  readonly rotations: readonly RetargetedQuatTrack[];
  readonly hipTrack?: { readonly times: Float32Array; readonly values: Float32Array };
}

/** Retargets raw Mesh2Motion bone tracks onto Drusniel's canonical 55-bone `HUMANOID` rig. */
export function retargetMesh2MotionTracks(
  name: string,
  duration: number,
  tracks: readonly RawBoneTrack[],
  { targetHipHeight = 0.92, sourceHipHeight = 0.95, restDeltas }: RetargetOptions = {}
): RetargetedClip {
  const hipScale = sourceHipHeight > 1e-4 ? targetHipHeight / sourceHipHeight : 1;
  const rotations: RetargetedQuatTrack[] = [];
  let hipTrack: RetargetedClip['hipTrack'];

  for (const track of tracks) {
    const mapped = mapMesh2MotionBone(track.bone);
    if (!mapped) continue;
    const idx = HUMANOID.index(mapped);
    if (track.property === 'quaternion') {
      const values = Float32Array.from(track.values);
      const delta = restDeltas?.[mapped];
      if (delta) {
        const invDelta = conjugate(delta);
        for (let i = 0; i < values.length; i += 4) {
          const q: Quat = [values[i]!, values[i + 1]!, values[i + 2]!, values[i + 3]!];
          const out = multiply(multiply(delta, q), invDelta);
          values.set(out, i);
        }
      }
      rotations.push({ boneIndex: idx, boneName: mapped, times: Float32Array.from(track.times), values });
    } else if (track.property === 'position' && mapped === 'Hips') {
      const values = new Float32Array(track.values.length);
      const baseX = track.values[0] ?? 0;
      const baseY = track.values[1] ?? 0;
      const baseZ = track.values[2] ?? 0;
      for (let i = 0; i < track.values.length; i += 3) {
        values[i] = (track.values[i]! - baseX) * hipScale;
        values[i + 1] = (track.values[i + 1]! - baseY) * hipScale;
        values[i + 2] = (track.values[i + 2]! - baseZ) * hipScale;
      }
      hipTrack = { times: Float32Array.from(track.times), values };
    }
  }

  return { name, duration: Math.max(0, duration), rotations, ...(hipTrack ? { hipTrack } : {}) };
}

function findSegment(times: Float32Array, t: number): readonly [number, number, number] {
  const n = times.length;
  if (n <= 1 || t <= times[0]!) return [0, 0, 0];
  if (t >= times[n - 1]!) return [n - 1, n - 1, 0];
  let lo = 0;
  let hi = n - 1;
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1;
    if (times[mid]! <= t) lo = mid;
    else hi = mid;
  }
  const span = times[hi]! - times[lo]!;
  return [lo, hi, span > 1e-6 ? clamp((t - times[lo]!) / span, 0, 1) : 0];
}

/**
 * Samples a retargeted Mesh2Motion clip into a Drusniel `NpcPose` at `time` seconds,
 * automatically deriving `Left/RightForeArmTwist` via swing-twist and `SkirtFront/SkirtBack` from thigh swing.
 */
export function sampleRetargetedClip(clip: RetargetedClip, time: number, loop = true): NpcPose {
  const t = clip.duration > 1e-6 ? (loop ? ((time % clip.duration) + clip.duration) % clip.duration : clamp(time, 0, clip.duration)) : 0;
  const turns = new Float32Array(NPC_BONES.length * 4);
  for (let i = 0; i < NPC_BONES.length; i += 1) turns[i * 4 + 3] = 1;

  for (const track of clip.rotations) {
    const [a, b, alpha] = findSegment(track.times, t);
    const qA: Quat = [track.values[a * 4]!, track.values[a * 4 + 1]!, track.values[a * 4 + 2]!, track.values[a * 4 + 3]!];
    const qB: Quat = [track.values[b * 4]!, track.values[b * 4 + 1]!, track.values[b * 4 + 2]!, track.values[b * 4 + 3]!];
    turns.set(nlerp(qA, qB, alpha), track.boneIndex * 4);
  }

  // Derive ForeArmTwist from Hand's local rotation relative to ForeArm via swing-twist around -Y.
  for (const side of ['Left', 'Right'] as const) {
    const handIdx = HUMANOID.index(`${side}Hand`) * 4;
    const twistIdx = HUMANOID.index(`${side}ForeArmTwist`) * 4;
    const handLocal: Quat = [turns[handIdx]!, turns[handIdx + 1]!, turns[handIdx + 2]!, turns[handIdx + 3]!];
    const { twist } = swingTwist(handLocal, [0, -1, 0]);
    turns.set(nlerp(IDENTITY, twist, 0.55), twistIdx);
  }

  // Drive SkirtFront / SkirtBack from thigh flexion pitch so Mesh2Motion animations never clip skirts.
  const thighPitch = (side: 'Left' | 'Right'): number => {
    const i = HUMANOID.index(`${side}UpLeg`) * 4;
    const qx = turns[i]!, qw = turns[i + 3]!;
    return 2 * Math.atan2(qx, qw);
  };
  const [lPitch, rPitch] = [thighPitch('Left'), thighPitch('Right')];
  const ahead = Math.max(0.02, -lPitch, -rPitch);
  const behind = Math.max(0.02, lPitch, rPitch);
  turns.set(axisAngle(X_AXIS, -ahead * 0.85), HUMANOID.index('SkirtFront') * 4);
  turns.set(axisAngle(X_AXIS, behind * 0.75), HUMANOID.index('SkirtBack') * 4);

  // Keep capes hanging downward under gravity even when Spine2 pitches forward in bows or crouches.
  let chestWorld: Quat = IDENTITY;
  for (const boneName of ['Root', 'Hips', 'Spine', 'Spine1', 'Spine2'] as const) {
    const i = HUMANOID.index(boneName) * 4;
    chestWorld = multiply(chestWorld, [turns[i]!, turns[i + 1]!, turns[i + 2]!, turns[i + 3]!]);
  }
  turns.set(nlerp(IDENTITY, conjugate(chestWorld), 0.75), HUMANOID.index('Cape1') * 4);

  const hip = new Float32Array(3);
  if (clip.hipTrack && clip.hipTrack.times.length > 0) {
    const [a, b, alpha] = findSegment(clip.hipTrack.times, t);
    for (let k = 0; k < 3; k += 1) {
      hip[k] = clip.hipTrack.values[a * 3 + k]! * (1 - alpha) + clip.hipTrack.values[b * 3 + k]! * alpha;
    }
  }
  return { turns, hip };
}

type BakedClipRecord = {
  readonly duration: number;
  readonly samples: number;
  readonly tracks: Readonly<Record<string, readonly number[]>>;
  readonly hip?: readonly number[];
};

const BAKED_CLIPS = mesh2motionData.clips as Readonly<Record<string, BakedClipRecord>>;

/** All 20 built-in CC0 Mesh2Motion animation clips baked into the library. */
export const MESH2MOTION_CLIP_IDS = [
  'cheer', 'clap', 'bow', 'angry', 'confused', 'defend', 'dodgeLeft', 'dodgeRight', 'dodgeBack',
  'daggerStab', 'bowPull', 'bowRelease', 'farmHarvest', 'farmWater', 'fishingCast', 'fishingReel',
  'dance', 'drunkWalk', 'crouchIdle', 'crouchWalk'
] as const;
export type Mesh2MotionClipId = (typeof MESH2MOTION_CLIP_IDS)[number];

const bakedCache = new Map<string, RetargetedClip>();

/** Returns the cached `RetargetedClip` for a built-in CC0 Mesh2Motion clip (normalized to 1 m hip height). */
export function getMesh2MotionClip(id: Mesh2MotionClipId): RetargetedClip {
  const cached = bakedCache.get(id);
  if (cached) return cached;
  const raw = BAKED_CLIPS[id];
  if (!raw) throw new Error(`Unknown Mesh2Motion clip: ${String(id)}.`);
  const times = new Float32Array(raw.samples);
  for (let i = 0; i < raw.samples; i += 1) times[i] = (i / Math.max(1, raw.samples - 1)) * raw.duration;
  const rotations: RetargetedQuatTrack[] = Object.entries(raw.tracks).map(([boneName, values]) => ({
    boneIndex: HUMANOID.index(boneName),
    boneName,
    times,
    values: Float32Array.from(values)
  }));
  const hipTrack = raw.hip ? { times, values: Float32Array.from(raw.hip) } : undefined;
  const clip: RetargetedClip = { name: id, duration: raw.duration, rotations, ...(hipTrack ? { hipTrack } : {}) };
  bakedCache.set(id, clip);
  return clip;
}

export function mesh2MotionDuration(id: Mesh2MotionClipId): number {
  return getMesh2MotionClip(id).duration;
}

/**
 * Samples any built-in CC0 Mesh2Motion clip into a proportion-scaled `NpcPose` for any Drusniel race
 * (`legLength` scales normalized hip displacement cleanly for dwarfs, goblins, humans, elves, and giants).
 */
export function sampleMesh2MotionClip(id: Mesh2MotionClipId, time: number, legLength = 0.92, loop = true): NpcPose {
  const pose = sampleRetargetedClip(getMesh2MotionClip(id), time, loop);
  if (legLength !== 1) {
    pose.hip[0]! *= legLength;
    pose.hip[1]! *= legLength;
    pose.hip[2]! *= legLength;
  }
  return pose;
}
