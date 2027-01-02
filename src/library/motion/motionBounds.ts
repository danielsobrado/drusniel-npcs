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
    for (let row = 0; row < clips * BAKED_FRAMES; row += 1) {
      const m = row * stride + bone * 8;
      const qx = motion[m]!, qy = motion[m + 1]!, qz = motion[m + 2]!, qw = motion[m + 3]!;
      const dx = motion[m + 4]!, dy = motion[m + 5]!, dz = motion[m + 6]!, dw = motion[m + 7]!;
      const tx = 2 * (qw * dx - dw * qx + qy * dz - qz * dy);
      const ty = 2 * (qw * dy - dw * qy + qz * dx - qx * dz);
      const tz = 2 * (qw * dz - dw * qz + qx * dy - qy * dx);
      const xx = qx * qx, yy = qy * qy, zz = qz * qz;
      const xy = qx * qy, xz = qx * qz, yz = qy * qz;
      const wx = qw * qx, wy = qw * qy, wz = qw * qz;
      const r00 = 1 - 2 * (yy + zz), r01 = 2 * (xy - wz), r02 = 2 * (xz + wy);
      const r10 = 2 * (xy + wz), r11 = 1 - 2 * (xx + zz), r12 = 2 * (yz - wx);
      const r20 = 2 * (xz - wy), r21 = 2 * (yz + wx), r22 = 1 - 2 * (xx + yy);
      const rows = [
        [r00, r01, r02, tx],
        [r10, r11, r12, ty],
        [r20, r21, r22, tz]
      ] as const;
      for (let axis = 0; axis < 3; axis += 1) {
        const [a, b, c, t] = rows[axis]!;
        const at = a * middle[0]! + b * middle[1]! + c * middle[2]! + t;
        const reach = Math.abs(a) * half[0]! + Math.abs(b) * half[1]! + Math.abs(c) * half[2]!;
        min[axis] = Math.min(min[axis]!, at - reach);
        max[axis] = Math.max(max[axis]!, at + reach);
      }
    }
  }
  return { min: min as unknown as Vec3, max: max as unknown as Vec3 };
}
