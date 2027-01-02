import type { NpcMesh } from '../NpcMesh';
import type { Rig } from './Rig';

export interface RefineSkinOptions {
  /** Number of chart-local Laplacian smoothing passes (default 2). */
  readonly iterations?: number;
  /** Smoothing strength per pass in (0, 1] (default 0.25). */
  readonly lambda?: number;
  /** Sub-threshold weights below this value are pruned before renormalization (default 0.015). */
  readonly pruneThreshold?: number;
}

const RIGID_NAME = /^(?:Root|Head|Jaw|(?:Left|Right)(?:Eye|Lid|Hand(?:Thumb|Index|Middle|Ring|Pinky)[12]))$/u;

/**
 * Topology-aware, chart-bounded skin-weight refinement inspired by SkinTokens' GRPO rewards
 * (deformation smoothness + sparsity + zero cross-part bleeding).
 *
 * Smooths soft joint transitions only across edges within the same mesh chart, keeps rigid face,
 * eye, and finger attachments locked, prunes sub-threshold noise, and renormalizes top-4 weights.
 */
export function refineSkinWeights(mesh: NpcMesh, rig: Rig, options: RefineSkinOptions = {}): NpcMesh {
  const iterations = Math.max(0, Math.floor(options.iterations ?? 2));
  const lambda = Math.min(1, Math.max(0, options.lambda ?? 0.25));
  const pruneThreshold = Math.max(0, options.pruneThreshold ?? 0.015);
  const count = mesh.position.length / 3;
  if (!count || iterations === 0) return mesh;

  const levelBones = rig.levels[mesh.level];
  const rigidLocal = new Uint8Array(levelBones.length);
  for (let i = 0; i < levelBones.length; i += 1) {
    const name = rig.names[levelBones[i]!] ?? '';
    if (RIGID_NAME.test(name)) rigidLocal[i] = 1;
  }

  // Map each vertex to its chart id so smoothing never bleeds across disconnected garment/body parts.
  const chartOf = new Int32Array(count).fill(-1);
  mesh.charts.forEach((chart, ci) => {
    const end = Math.min(count, chart.start + chart.count);
    for (let v = chart.start; v < end; v += 1) chartOf[v] = ci;
  });

  // Lock vertices dominated by rigid bones or single-bone rigid islands (eyes, teeth, tools, hair).
  const locked = new Uint8Array(count);
  for (let v = 0; v < count; v += 1) {
    let active = 0;
    let hasRigid = false;
    for (let k = 0; k < 4; k += 1) {
      const w = mesh.skinWeight[v * 4 + k]!;
      if (w > 1e-5) {
        active += 1;
        if (rigidLocal[mesh.skinIndex[v * 4 + k]!]) hasRigid = true;
      }
    }
    if (hasRigid || active <= 1) locked[v] = 1;
  }

  // Build deduplicated intra-chart neighbor lists.
  const neighbors: number[][] = Array.from({ length: count }, () => []);
  const link = (a: number, b: number): void => {
    if (a === b || chartOf[a] !== chartOf[b]) return;
    if (!neighbors[a]!.includes(b)) neighbors[a]!.push(b);
    if (!neighbors[b]!.includes(a)) neighbors[b]!.push(a);
  };
  for (let t = 0; t < mesh.index.length; t += 3) {
    const a = mesh.index[t]!, b = mesh.index[t + 1]!, c = mesh.index[t + 2]!;
    link(a, b);
    link(b, c);
    link(c, a);
  }

  let curIdx = new Uint8Array(mesh.skinIndex);
  let curW = new Float32Array(mesh.skinWeight);
  const nextIdx = new Uint8Array(curIdx.length);
  const nextW = new Float32Array(curW.length);
  const accum = new Map<number, number>();

  for (let pass = 0; pass < iterations; pass += 1) {
    for (let v = 0; v < count; v += 1) {
      const base = v * 4;
      const nb = neighbors[v]!;
      if (locked[v] || nb.length === 0) {
        for (let k = 0; k < 4; k += 1) {
          nextIdx[base + k] = curIdx[base + k]!;
          nextW[base + k] = curW[base + k]!;
        }
        continue;
      }

      accum.clear();
      const selfShare = 1 - lambda;
      for (let k = 0; k < 4; k += 1) {
        const w = curW[base + k]!;
        if (w > 0) accum.set(curIdx[base + k]!, (accum.get(curIdx[base + k]!) ?? 0) + w * selfShare);
      }

      const nbShare = lambda / nb.length;
      for (let n = 0; n < nb.length; n += 1) {
        const nBase = nb[n]! * 4;
        for (let k = 0; k < 4; k += 1) {
          const w = curW[nBase + k]!;
          if (w > 0) accum.set(curIdx[nBase + k]!, (accum.get(curIdx[nBase + k]!) ?? 0) + w * nbShare);
        }
      }

      const top = [...accum.entries()]
        .filter(([, w]) => w >= pruneThreshold)
        .sort((a, b) => b[1] - a[1])
        .slice(0, 4);

      if (top.length === 0) {
        for (let k = 0; k < 4; k += 1) {
          nextIdx[base + k] = curIdx[base + k]!;
          nextW[base + k] = curW[base + k]!;
        }
        continue;
      }

      const sum = top.reduce((acc, [, w]) => acc + w, 0);
      for (let k = 0; k < 4; k += 1) {
        const entry = top[k];
        if (entry) {
          nextIdx[base + k] = entry[0];
          nextW[base + k] = entry[1] / sum;
        } else {
          nextIdx[base + k] = 0;
          nextW[base + k] = 0;
        }
      }
    }
    curIdx.set(nextIdx);
    curW.set(nextW);
  }

  return { ...mesh, skinIndex: curIdx, skinWeight: curW };
}

/**
 * FSQ-inspired discrete quantization of 4-bone normalized skin weights into Uint8 (75% smaller than Float32).
 * Uses largest-remainder error diffusion so every vertex's 4 quantized weights sum to exact 255.
 */
export function packSkinWeights(skinWeight: Float32Array): Uint8Array {
  const out = new Uint8Array(skinWeight.length);
  const rem = [0, 0, 0, 0];
  for (let base = 0; base < skinWeight.length; base += 4) {
    let sum = 0;
    for (let k = 0; k < 4; k += 1) {
      const scaled = Math.max(0, Math.min(1, skinWeight[base + k]!)) * 255;
      const floored = Math.floor(scaled);
      out[base + k] = floored;
      rem[k] = scaled - floored;
      sum += floored;
    }
    let deficit = 255 - sum;
    while (deficit > 0) {
      let best = 0;
      for (let k = 1; k < 4; k += 1) if (rem[k]! > rem[best]!) best = k;
      out[base + best] = (out[base + best]! + 1) & 0xff;
      rem[best] = -1;
      deficit -= 1;
    }
  }
  return out;
}

/** Unpacks Uint8 quantized skin weights back into normalized Float32 weights. */
export function unpackSkinWeights(packed: Uint8Array): Float32Array {
  const out = new Float32Array(packed.length);
  for (let i = 0; i < packed.length; i += 1) out[i] = packed[i]! / 255;
  return out;
}
