import type { NpcPose } from '../motion/solve';
import { placeBones } from '../motion/skin';
import type { NpcMesh } from '../NpcMesh';
import { add, cross, length, rotate, sub, type Quat, type Vec3 } from '../vec';
import { HUMANOID } from './bones';
import type { Rig } from './Rig';

/**
 * Computes per-vertex rest-pose Centers of Rotation (Le & Hodgins 2016, SIGGRAPH) from mesh topology
 * and skinning weights. Vertices weighted to a single bone have CoR equal to their rest position;
 * multi-bone joint vertices average neighboring triangle centroids weighted by skin-weight similarity.
 */
export function computeCentersOfRotation(mesh: Pick<NpcMesh, 'position' | 'index' | 'skinIndex' | 'skinWeight'>, sigma = 0.1): Float32Array {
  const vertexCount = mesh.position.length / 3;
  const cors = new Float32Array(mesh.position.length);
  const wSum = new Float32Array(vertexCount);
  const inv2s2 = 1 / (2 * sigma * sigma);

  const triCount = mesh.index.length / 3;
  const triArea = new Float32Array(triCount);
  const triCenter = new Float32Array(triCount * 3);
  const triBones = new Int16Array(triCount * 4);
  const triWeights = new Float32Array(triCount * 4);

  // Precompute triangle areas, centroids, and average bone weights.
  for (let t = 0; t < triCount; t += 1) {
    const a = mesh.index[t * 3]!, b = mesh.index[t * 3 + 1]!, c = mesh.index[t * 3 + 2]!;
    const ax = mesh.position[a * 3]!, ay = mesh.position[a * 3 + 1]!, az = mesh.position[a * 3 + 2]!;
    const bx = mesh.position[b * 3]!, by = mesh.position[b * 3 + 1]!, bz = mesh.position[b * 3 + 2]!;
    const cx = mesh.position[c * 3]!, cy = mesh.position[c * 3 + 1]!, cz = mesh.position[c * 3 + 2]!;
    triCenter[t * 3] = (ax + bx + cx) / 3;
    triCenter[t * 3 + 1] = (ay + by + cy) / 3;
    triCenter[t * 3 + 2] = (az + bz + cz) / 3;
    triArea[t] = 0.5 * length(cross([bx - ax, by - ay, bz - az], [cx - ax, cy - ay, cz - az]));
    // Use vertex `a` as representative weight tuple for fast O(V) similarity over local neighborhood.
    for (let k = 0; k < 4; k += 1) {
      triBones[t * 4 + k] = mesh.skinIndex[a * 4 + k]!;
      triWeights[t * 4 + k] = (mesh.skinWeight[a * 4 + k]! + mesh.skinWeight[b * 4 + k]! + mesh.skinWeight[c * 4 + k]!) / 3;
    }
  }

  // Build vertex -> incident triangles adjacency for fast localized CoR accumulation.
  const incident: number[][] = Array.from({ length: vertexCount }, () => []);
  for (let t = 0; t < triCount; t += 1) {
    incident[mesh.index[t * 3]!]!.push(t);
    incident[mesh.index[t * 3 + 1]!]!.push(t);
    incident[mesh.index[t * 3 + 2]!]!.push(t);
  }

  for (let v = 0; v < vertexCount; v += 1) {
    // Single-bone rigid vertices keep their rest position as CoR.
    const w0 = mesh.skinWeight[v * 4]!;
    const w1 = mesh.skinWeight[v * 4 + 1]!;
    if (w0 >= 0.995 || w1 <= 1e-4) {
      cors[v * 3] = mesh.position[v * 3]!;
      cors[v * 3 + 1] = mesh.position[v * 3 + 1]!;
      cors[v * 3 + 2] = mesh.position[v * 3 + 2]!;
      continue;
    }
    const b0 = mesh.skinIndex[v * 4]!;
    const b1 = mesh.skinIndex[v * 4 + 1]!;
    let cx = 0, cy = 0, cz = 0, total = 0;
    const tris = incident[v]!;
    for (let i = 0; i < tris.length; i += 1) {
      const t = tris[i]!;
      const area = triArea[t]!;
      if (area <= 1e-10) continue;
      // Similarity kernel s(w_v, w_t) focused on the primary bone pair (b0, b1).
      let tw0 = 0, tw1 = 0;
      for (let k = 0; k < 4; k += 1) {
        const tb = triBones[t * 4 + k]!;
        if (tb === b0) tw0 += triWeights[t * 4 + k]!;
        else if (tb === b1) tw1 += triWeights[t * 4 + k]!;
      }
      const prod = w0 * w1 * tw0 * tw1;
      if (prod <= 1e-10) continue;
      const diff = w0 * w1 - tw0 * tw1;
      const sim = area * prod * Math.exp(-(diff * diff) * inv2s2);
      cx += triCenter[t * 3]! * sim;
      cy += triCenter[t * 3 + 1]! * sim;
      cz += triCenter[t * 3 + 2]! * sim;
      total += sim;
    }
    wSum[v] = total;
    if (total > 1e-10) {
      cors[v * 3] = cx / total;
      cors[v * 3 + 1] = cy / total;
      cors[v * 3 + 2] = cz / total;
    } else {
      cors[v * 3] = mesh.position[v * 3]!;
      cors[v * 3 + 1] = mesh.position[v * 3 + 1]!;
      cors[v * 3 + 2] = mesh.position[v * 3 + 2]!;
    }
  }
  return cors;
}

/**
 * Evaluates Optimized Centers of Rotation skinning (Le & Hodgins 2016) for a posed mesh:
 * blends bone rotations as a hemisphere-aligned unit quaternion around each vertex's precomputed CoR
 * and translates the CoR via LBS—eliminating both LBS elbow collapse and DQS joint bulging.
 */
export function skinCoR(
  mesh: Pick<NpcMesh, 'level' | 'position' | 'skinIndex' | 'skinWeight'>,
  cors: Float32Array,
  joints: readonly Vec3[],
  pose: NpcPose,
  rig: Rig = HUMANOID
): Float32Array {
  const placed = placeBones(joints, pose, rig);
  const bones = rig.levels[mesh.level];
  const out = new Float32Array(mesh.position.length);
  const vertexCount = mesh.position.length / 3;

  for (let v = 0; v < vertexCount; v += 1) {
    const p: Vec3 = [mesh.position[v * 3]!, mesh.position[v * 3 + 1]!, mesh.position[v * 3 + 2]!];
    const cor: Vec3 = [cors[v * 3]!, cors[v * 3 + 1]!, cors[v * 3 + 2]!];
    let qx = 0, qy = 0, qz = 0, qw = 0;
    let px = 0, py = 0, pz = 0;
    let ref: Quat | null = null;

    for (let k = 0; k < 4; k += 1) {
      const w = mesh.skinWeight[v * 4 + k]!;
      if (w <= 0) continue;
      const bone = bones[mesh.skinIndex[v * 4 + k]!]!;
      const { at, turn } = placed[bone]!;
      if (!ref) ref = turn;
      const dot = ref[0] * turn[0] + ref[1] * turn[1] + ref[2] * turn[2] + ref[3] * turn[3];
      const s = dot < 0 ? -w : w;
      qx += turn[0] * s;
      qy += turn[1] * s;
      qz += turn[2] * s;
      qw += turn[3] * s;

      // LBS transform of the CoR point.
      const moved = add(at, rotate(turn, sub(cor, joints[bone]!)));
      px += moved[0] * w;
      py += moved[1] * w;
      pz += moved[2] * w;
    }

    const qLen = Math.hypot(qx, qy, qz, qw) || 1;
    const q: Quat = [qx / qLen, qy / qLen, qz / qLen, qw / qLen];
    const rotated = rotate(q, sub(p, cor));
    const final = add([px, py, pz], rotated);
    out[v * 3] = final[0];
    out[v * 3 + 1] = final[1];
    out[v * 3 + 2] = final[2];
  }
  return out;
}
