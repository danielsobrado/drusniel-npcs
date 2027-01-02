import { ZONE } from '../body/MeshDraft';
import type { NpcPose } from '../motion/solve';
import type { NpcMesh } from '../NpcMesh';
import type { Vec3 } from '../vec';
import { bendMesh } from './checkRig';
import { HUMANOID } from './bones';
import type { Rig } from './Rig';

export interface ClippingReport {
  /** Number of skin vertices found protruding past a covering garment shell. */
  readonly count: number;
  /** Maximum protrusion depth in metres (0 if clean). */
  readonly maxDepth: number;
}

/**
 * Automated interpenetration QA: checks whether posed torso/limb skin vertices poke outside
 * nearby covering cloth/armor garment vertices along the local radial direction.
 */
export function checkSkinClipping(
  mesh: NpcMesh,
  joints: readonly Vec3[],
  pose: NpcPose,
  rig: Rig = HUMANOID,
  tolerance = 0.008
): ClippingReport {
  const posed = bendMesh(mesh, joints, rig, pose);
  const skinIds: number[] = [];
  const garmentBins = new Map<number, number[]>();
  const binHeight = 0.04;

  for (const { role, start, count } of mesh.charts) {
    if (role === 'face' || role === 'eye' || role === 'mouth' || role === 'teeth' || role === 'tusk' || role === 'hair' || role === 'hood' || role === 'headwear' || role === 'tool') continue;
    for (let i = start; i < start + count; i += 1) {
      const zone = mesh.traits[i * 4]!;
      const y = posed[i * 3 + 1]!;
      if (zone === ZONE.skin && role === 'body') {
        skinIds.push(i);
      } else if (role === 'garment' && zone !== ZONE.skin) {
        const b = Math.floor(y / binHeight);
        let list = garmentBins.get(b);
        if (!list) garmentBins.set(b, (list = []));
        list.push(i);
      }
    }
  }

  let count = 0;
  let maxDepth = 0;
  for (const s of skinIds) {
    const sx = posed[s * 3]!, sy = posed[s * 3 + 1]!, sz = posed[s * 3 + 2]!;
    const sr = Math.hypot(sx, sz);
    if (sr < 0.02) continue;
    const sAng = Math.atan2(sx, sz);
    const b = Math.floor(sy / binHeight);
    let nearestGap = Infinity;
    let covered = false;
    for (let db = -1; db <= 1; db += 1) {
      const bin = garmentBins.get(b + db);
      if (!bin) continue;
      for (let k = 0; k < bin.length; k += 1) {
        const g = bin[k]!;
        const gx = posed[g * 3]!, gy = posed[g * 3 + 1]!, gz = posed[g * 3 + 2]!;
        if (Math.abs(gy - sy) > 0.025) continue;
        const gAng = Math.atan2(gx, gz);
        let dAng = Math.abs(gAng - sAng);
        if (dAng > Math.PI) dAng = 2 * Math.PI - dAng;
        if (dAng > 0.14) continue;
        const gr = Math.hypot(gx, gz);
        const gap = gr - sr;
        if (Math.abs(gap) < 0.04) {
          covered = true;
          if (gap < nearestGap) nearestGap = gap;
        }
      }
    }
    if (covered && nearestGap < -tolerance) {
      const depth = -nearestGap - tolerance;
      count += 1;
      if (depth > maxDepth) maxDepth = depth;
    }
  }

  return { count, maxDepth };
}
