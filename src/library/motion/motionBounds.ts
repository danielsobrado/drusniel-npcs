import type { NpcMesh } from '../NpcMesh';
import type { Vec3 } from '../vec';
import { BAKED_FRAMES } from './bakeMotion';

export interface MotionBounds {
  readonly min: Vec3;
  readonly max: Vec3;
}

/**
 * A box round a body in everything it does. Each bone's own vertices, as a box at rest, are taken through every baked
 * moment. What is drawn is a mean of those matrices, between bones and between moments, with weights that are never
 * below nothing: so no vertex can leave the box. `mesh` hangs on the bones of `motion`, `stride` floats to a moment.
 */
export function motionBounds(mesh: Pick<NpcMesh, 'position' | 'skinIndex' | 'skinWeight'>, motion: Float32Array, stride: number, clips: number): MotionBounds {
  const rest = new Map<number, { readonly min: number[]; readonly max: number[] }>();
  for (let k = 0; k < mesh.skinWeight.length; k += 1) {
    if (mesh.skinWeight[k]! <= 0) continue;
    const bone = mesh.skinIndex[k]!;
    let box = rest.get(bone);
    if (!box) rest.set(bone, box = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] });
    for (let axis = 0; axis < 3; axis += 1) {
      const value = mesh.position[Math.floor(k / 4) * 3 + axis]!;
      box.min[axis] = Math.min(box.min[axis]!, value);
      box.max[axis] = Math.max(box.max[axis]!, value);
    }
  }
  const [min, max] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]];
  for (const [bone, box] of rest) {
    const middle = box.min.map((low, axis) => (low + box.max[axis]!) / 2);
    const half = box.min.map((low, axis) => (box.max[axis]! - low) / 2);
    for (let row = 0; row < clips * BAKED_FRAMES; row += 1) for (let axis = 0; axis < 3; axis += 1) {
      const m = row * stride + bone * 12 + axis * 4;
      const at = motion[m]! * middle[0]! + motion[m + 1]! * middle[1]! + motion[m + 2]! * middle[2]! + motion[m + 3]!;
      const reach = Math.abs(motion[m]!) * half[0]! + Math.abs(motion[m + 1]!) * half[1]! + Math.abs(motion[m + 2]!) * half[2]!;
      min[axis] = Math.min(min[axis]!, at - reach);
      max[axis] = Math.max(max[axis]!, at + reach);
    }
  }
  return { min: min as unknown as Vec3, max: max as unknown as Vec3 };
}
