import type { NpcMesh } from '../NpcMesh';
import { placeBones } from '../motion/skin';
import type { NpcPose } from '../motion/solve';
import { add, along, cross, length, rotate, sub, type Vec3 } from '../vec';
import type { Rig } from './Rig';

/** What is wrong with a body that is built. Empty when nothing is. */
export function checkRig(mesh: NpcMesh, joints: readonly Vec3[], rig: Rig): string[] {
  const found: string[] = [];
  const say = (text: string): void => {
    if (!found.includes(text)) found.push(text);
  };
  const bones = rig.levels[mesh.level];
  if (joints.length !== rig.names.length) say(`the skeleton has ${rig.names.length} bones but ${joints.length} joints`);
  if (rig.parents[0] !== -1 || length(joints[0]!) > 1e-9) say('the root is not at the origin');
  rig.parents.forEach((parent, bone) => {
    if (parent >= bone) say(`${rig.names[bone]} comes before its parent`);
    if (bone > 0 && parent < 0) say(`${rig.names[bone]} hangs on nothing`);
  });
  if (![mesh.position, mesh.normal, mesh.uv, mesh.skinWeight, mesh.traits].every((list) => list.every(Number.isFinite))) say('a number is not finite');
  for (let i = 0; i < mesh.position.length / 3; i += 1) {
    let sum = 0;
    for (let k = i * 4; k < i * 4 + 4; k += 1) {
      const share = mesh.skinWeight[k]!;
      sum += share;
      if (share < 0) say('a weight is below nothing');
      if (share > 0 && mesh.skinIndex[k]! >= bones.length) say('a vertex hangs on a bone that is not there');
    }
    if (Math.abs(sum - 1) > 1e-3) say('weights do not add up to 1');
    if (Math.abs(Math.hypot(mesh.normal[i * 3]!, mesh.normal[i * 3 + 1]!, mesh.normal[i * 3 + 2]!) - 1) > 0.02) say('a normal is not of length 1');
  }
  if (mesh.index.some((vertex) => vertex >= mesh.position.length / 3)) say('a triangle has a corner that is not there');
  return found;
}

/** Where all vertices are in a pose, as a graphics card would bend them. */
export function bendMesh(mesh: NpcMesh, joints: readonly Vec3[], rig: Rig, pose: NpcPose): Float32Array {
  const placed = placeBones(joints, pose, rig);
  const bones = rig.levels[mesh.level].map((bone) => ({ ...placed[bone]!, rest: joints[bone]! }));
  const out = new Float32Array(mesh.position.length);
  for (let i = 0; i < out.length / 3; i += 1) {
    const p: Vec3 = [mesh.position[i * 3]!, mesh.position[i * 3 + 1]!, mesh.position[i * 3 + 2]!];
    let sum: Vec3 = [0, 0, 0];
    for (let k = i * 4; k < i * 4 + 4; k += 1) {
      const share = mesh.skinWeight[k]!;
      if (share === 0) continue;
      const { at, turn, rest } = bones[mesh.skinIndex[k]!]!;
      sum = along(sum, add(at, rotate(turn, sub(p, rest))), share);
    }
    out.set(sum, i * 3);
  }
  return out;
}

export interface Strain {
  /** Area of the surface that is stretched to more than three times its own, as a share of all. */
  readonly stretched: number;
  /** And of what is squeezed to less than a fifth. */
  readonly squeezed: number;
  /** Where most of the stretching is. */
  readonly worst: string;
}

/** How badly a pose pulls the surface about. Smooth joints keep both shares small. */
export function strainOf(mesh: NpcMesh, joints: readonly Vec3[], rig: Rig, pose: NpcPose): Strain {
  const bent = bendMesh(mesh, joints, rig, pose);
  const area = (list: Float32Array, t: number): number => {
    const [a, b, c] = [0, 1, 2].map((k) => {
      const v = mesh.index[t + k]! * 3;
      return [list[v]!, list[v + 1]!, list[v + 2]!] as Vec3;
    }) as [Vec3, Vec3, Vec3];
    return length(cross(sub(b, a), sub(c, a))) / 2;
  };
  let [all, stretched, squeezed] = [0, 0, 0];
  const byBone = new Map<number, number>();
  for (let t = 0; t < mesh.index.length; t += 3) {
    const [before, after] = [area(mesh.position, t), area(bent, t)];
    if (before < 1e-9) continue;
    all += before;
    if (after > before * 3) {
      stretched += before;
      const v = mesh.index[t]! * 4;
      const bone = mesh.skinIndex[v]!;
      byBone.set(bone, (byBone.get(bone) ?? 0) + before);
    } else if (after < before * 0.2) squeezed += before;
  }
  const worst = [...byBone].sort((a, b) => b[1] - a[1])[0];
  return { stretched: stretched / all, squeezed: squeezed / all, worst: worst ? rig.names[rig.levels[mesh.level][worst[0]]!]! : '' };
}
