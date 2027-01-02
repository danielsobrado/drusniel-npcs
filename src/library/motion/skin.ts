import type { Vec3 } from '../vec';
import { add, multiply, rotate, sub, type Quat } from '../vec';
import { HUMANOID } from '../rig/bones';
import type { Rig } from '../rig/Rig';
import type { NpcPose } from './solve';

/** Where every bone is in a pose, and how it is turned: forward along the skeleton. */
export function placeBones(joints: readonly Vec3[], pose: NpcPose, { parents, hips }: Rig = HUMANOID): { at: Vec3; turn: Quat }[] {
  const jaw = pose.jawSlide ? HUMANOID.index('Jaw') : -1;
  const placed: { at: Vec3; turn: Quat }[] = [];
  joints.forEach((joint, bone) => {
    const own = pose.turns.subarray(bone * 4, bone * 4 + 4) as unknown as Quat;
    const parent = parents[bone] as number;
    if (parent < 0) {
      placed.push({ at: joint, turn: own });
      return;
    }
    const { at, turn } = placed[parent]!;
    let offset = sub(joint, joints[parent] as Vec3);
    if (bone === jaw) offset = add(offset, [0,0,pose.jawSlide!]);
    if (bone === hips) offset = add(offset, pose.hip as unknown as Vec3);
    placed.push({ at: add(at, rotate(turn, offset)), turn: multiply(turn, own) });
  });
  return placed;
}

/** Matrices that take a vertex at rest to where it is in a pose: 3 rows of 4 numbers to a bone, for the bones asked for. */
export function skinRows(joints: readonly Vec3[], pose: NpcPose, bones: readonly number[], out: Float32Array, offset = 0, rig: Rig = HUMANOID): void {
  const placed = placeBones(joints, pose, rig);
  bones.forEach((bone, i) => {
    const { at, turn } = placed[bone]!;
    const moved = sub(at, rotate(turn, joints[bone] as Vec3));
    const [x, y, z] = [rotate(turn, [1, 0, 0]), rotate(turn, [0, 1, 0]), rotate(turn, [0, 0, 1])];
    for (let row = 0; row < 3; row += 1) out.set([x[row]!, y[row]!, z[row]!, moved[row]!], offset + i * 12 + row * 4);
  });
}

/**
 * Dual quaternions that take a vertex at rest to where it is in a pose: 2 texels (8 floats) per bone.
 * Texel 0: unit rotation quaternion `q0 = [qx, qy, qz, qw]` (normalized with `qw >= 0` for hemisphere consistency).
 * Texel 1: dual part `qe = 0.5 * [tx, ty, tz, 0] ⊗ q0`.
 */
export function skinDualQuats(joints: readonly Vec3[], pose: NpcPose, bones: readonly number[], out: Float32Array, offset = 0, rig: Rig = HUMANOID): void {
  const placed = placeBones(joints, pose, rig);
  bones.forEach((bone, i) => {
    const { at, turn } = placed[bone]!;
    const [tx, ty, tz] = sub(at, rotate(turn, joints[bone] as Vec3));
    const len = Math.hypot(turn[0], turn[1], turn[2], turn[3]) || 1;
    const sign = turn[3] < 0 ? -1 : 1;
    const inv = sign / len;
    const qx = turn[0] * inv;
    const qy = turn[1] * inv;
    const qz = turn[2] * inv;
    const qw = turn[3] * inv;
    const dx = 0.5 * (tx * qw + ty * qz - tz * qy);
    const dy = 0.5 * (-tx * qz + ty * qw + tz * qx);
    const dz = 0.5 * (tx * qy - ty * qx + tz * qw);
    const dw = 0.5 * (-tx * qx - ty * qy - tz * qz);
    out.set([qx, qy, qz, qw, dx, dy, dz, dw], offset + i * 8);
  });
}
