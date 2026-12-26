import type { Vec3 } from '../vec';
import { add, multiply, rotate, sub, type Quat } from '../vec';
import { NPC_PARENTS, boneIndex } from '../rig/bones';
import type { NpcPose } from './solve';

const HIPS = boneIndex('Hips');

/** Where every bone is in a pose, and how it is turned: forward along the skeleton. */
export function placeBones(joints: readonly Vec3[], pose: NpcPose): { at: Vec3; turn: Quat }[] {
  const placed: { at: Vec3; turn: Quat }[] = [];
  joints.forEach((joint, bone) => {
    const own = pose.turns.subarray(bone * 4, bone * 4 + 4) as unknown as Quat;
    const parent = NPC_PARENTS[bone] as number;
    if (parent < 0) {
      placed.push({ at: joint, turn: own });
      return;
    }
    const { at, turn } = placed[parent]!;
    let offset = sub(joint, joints[parent] as Vec3);
    if (bone === HIPS) offset = add(offset, pose.hip as unknown as Vec3);
    placed.push({ at: add(at, rotate(turn, offset)), turn: multiply(turn, own) });
  });
  return placed;
}

/** Matrices that take a vertex at rest to where it is in a pose: 3 rows of 4 numbers to a bone, for the bones asked for. */
export function skinRows(joints: readonly Vec3[], pose: NpcPose, bones: readonly number[], out: Float32Array, offset = 0): void {
  const placed = placeBones(joints, pose);
  bones.forEach((bone, i) => {
    const { at, turn } = placed[bone]!;
    const moved = sub(at, rotate(turn, joints[bone] as Vec3));
    const [x, y, z] = [rotate(turn, [1, 0, 0]), rotate(turn, [0, 1, 0]), rotate(turn, [0, 0, 1])];
    for (let row = 0; row < 3; row += 1) out.set([x[row]!, y[row]!, z[row]!, moved[row]!], offset + i * 12 + row * 4);
  });
}
