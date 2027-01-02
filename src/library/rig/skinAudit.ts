import type { NpcMesh } from '../NpcMesh';
import type { Rig } from './Rig';

export interface SkinAudit {
  /** Mean L1 skin-weight discontinuity across connected intra-chart edges (lower is smoother). */
  readonly smoothness: number;
  /** Fraction of vertices influenced by non-adjacent bones (skeleton tree distance > 2). */
  readonly bleedRate: number;
  /** Mean number of active (non-zero) bone influences per vertex. */
  readonly meanInfluences: number;
  /** Fraction of non-zero influences below the sparsity noise threshold (0.015). */
  readonly noiseRate: number;
  /** Fraction of active level bones supported by at least one vertex (weight >= 0.25). */
  readonly coverage: number;
  /** Active level bones with no supporting vertex. */
  readonly uncoveredBones: readonly string[];
  /** Composite SkinTokens-inspired geometric score in [0, 100]. */
  readonly score: number;
}

export interface SkinDiff {
  readonly meanL1: number;
  readonly p95L1: number;
  readonly maxL1: number;
  readonly worstBone: string;
}

/** Shortest hop distance between two bones in the rig's parent tree. */
function treeDistance(parents: readonly number[], a: number, b: number): number {
  if (a === b) return 0;
  const depthA = new Map<number, number>();
  let cur = a, d = 0;
  while (cur >= 0) {
    depthA.set(cur, d++);
    cur = parents[cur]!;
  }
  cur = b;
  d = 0;
  while (cur >= 0) {
    const hit = depthA.get(cur);
    if (hit !== undefined) return hit + d;
    cur = parents[cur]!;
    d += 1;
  }
  return 99;
}

/**
 * Evaluates a rigged mesh against SkinTokens' four geometric GRPO reward dimensions:
 * deformation smoothness, cross-branch bleed rate, skinning sparsity, and volumetric bone coverage.
 */
export function auditSkinning(mesh: NpcMesh, rig: Rig): SkinAudit {
  const count = mesh.position.length / 3;
  const levelBones = rig.levels[mesh.level];
  const chartOf = new Int32Array(count).fill(-1);
  mesh.charts.forEach((chart, ci) => {
    const end = Math.min(count, chart.start + chart.count);
    for (let v = chart.start; v < end; v += 1) chartOf[v] = ci;
  });

  // Precompute pairwise tree distances between level bones.
  const nBones = levelBones.length;
  const dist = new Uint8Array(nBones * nBones);
  for (let i = 0; i < nBones; i += 1) {
    for (let j = i + 1; j < nBones; j += 1) {
      const hops = Math.min(255, treeDistance(rig.parents, levelBones[i]!, levelBones[j]!));
      dist[i * nBones + j] = hops;
      dist[j * nBones + i] = hops;
    }
  }

  let bleedVerts = 0;
  let totalActive = 0;
  let noiseCount = 0;
  const boneSupported = new Uint8Array(nBones);

  for (let v = 0; v < count; v += 1) {
    const base = v * 4;
    const activeBones: number[] = [];
    for (let k = 0; k < 4; k += 1) {
      const w = mesh.skinWeight[base + k]!;
      if (w <= 1e-6) continue;
      const b = mesh.skinIndex[base + k]!;
      activeBones.push(b);
      totalActive += 1;
      if (w < 0.015) noiseCount += 1;
      if (w >= 0.25 && b < nBones) boneSupported[b] = 1;
    }
    let bled = false;
    for (let i = 0; i < activeBones.length && !bled; i += 1) {
      for (let j = i + 1; j < activeBones.length; j += 1) {
        if (dist[activeBones[i]! * nBones + activeBones[j]!]! > 2) {
          bled = true;
          break;
        }
      }
    }
    if (bled) bleedVerts += 1;
  }

  // Edge-wise L1 weight discontinuity across intra-chart triangle edges.
  let edgeL1Sum = 0;
  let edgeCount = 0;
  const mapA = new Map<number, number>();
  const edgeDiff = (a: number, b: number): void => {
    if (chartOf[a] !== chartOf[b]) return;
    mapA.clear();
    for (let k = 0; k < 4; k += 1) {
      const w = mesh.skinWeight[a * 4 + k]!;
      if (w > 0) mapA.set(mesh.skinIndex[a * 4 + k]!, (mapA.get(mesh.skinIndex[a * 4 + k]!) ?? 0) + w);
    }
    let l1 = 0;
    for (let k = 0; k < 4; k += 1) {
      const w = mesh.skinWeight[b * 4 + k]!;
      if (w > 0) {
        const idx = mesh.skinIndex[b * 4 + k]!;
        mapA.set(idx, (mapA.get(idx) ?? 0) - w);
      }
    }
    for (const delta of mapA.values()) l1 += Math.abs(delta);
    edgeL1Sum += l1;
    edgeCount += 1;
  };
  for (let t = 0; t < mesh.index.length; t += 3) {
    const a = mesh.index[t]!, b = mesh.index[t + 1]!, c = mesh.index[t + 2]!;
    edgeDiff(a, b);
    edgeDiff(b, c);
    edgeDiff(c, a);
  }

  const uncoveredBones: string[] = [];
  let covered = 0;
  for (let i = 0; i < nBones; i += 1) {
    const full = levelBones[i]!;
    // Root is a ground-anchor bone with no skin of its own.
    if (rig.parents[full] === -1) { covered += 1; continue; }
    if (boneSupported[i]) covered += 1;
    else uncoveredBones.push(rig.names[full] ?? String(full));
  }

  const smoothness = edgeCount ? edgeL1Sum / edgeCount : 0;
  const bleedRate = count ? bleedVerts / count : 0;
  const meanInfluences = count ? totalActive / count : 0;
  const noiseRate = totalActive ? noiseCount / totalActive : 0;
  const coverage = nBones ? covered / nBones : 1;

  const smoothTerm = Math.max(0, 1 - smoothness * 4);
  const bleedTerm = Math.max(0, 1 - bleedRate * 5);
  const sparseTerm = Math.max(0, 1 - noiseRate * 4);
  const score = Math.round((smoothTerm * 0.35 + bleedTerm * 0.35 + sparseTerm * 0.15 + coverage * 0.15) * 1000) / 10;

  return { smoothness, bleedRate, meanInfluences, noiseRate, coverage, uncoveredBones, score };
}

/** Computes per-vertex L1 skin-weight divergence between two skinnings of the same mesh. */
export function compareSkinWeights(a: Pick<NpcMesh, 'skinIndex' | 'skinWeight' | 'level'>, b: Pick<NpcMesh, 'skinIndex' | 'skinWeight' | 'level'>, rig: Rig): SkinDiff {
  const count = Math.min(a.skinWeight.length, b.skinWeight.length) / 4;
  if (!count) return { meanL1: 0, p95L1: 0, maxL1: 0, worstBone: '' };
  const diffs = new Float32Array(count);
  const byBone = new Map<number, number>();
  const acc = new Map<number, number>();
  let sum = 0, maxL1 = 0;

  for (let v = 0; v < count; v += 1) {
    acc.clear();
    const base = v * 4;
    for (let k = 0; k < 4; k += 1) {
      const wa = a.skinWeight[base + k]!;
      if (wa > 0) acc.set(a.skinIndex[base + k]!, (acc.get(a.skinIndex[base + k]!) ?? 0) + wa);
      const wb = b.skinWeight[base + k]!;
      if (wb > 0) acc.set(b.skinIndex[base + k]!, (acc.get(b.skinIndex[base + k]!) ?? 0) - wb);
    }
    let l1 = 0;
    for (const [bone, delta] of acc) {
      const ad = Math.abs(delta);
      l1 += ad;
      byBone.set(bone, (byBone.get(bone) ?? 0) + ad);
    }
    diffs[v] = l1;
    sum += l1;
    if (l1 > maxL1) maxL1 = l1;
  }

  diffs.sort();
  const p95L1 = diffs[Math.min(count - 1, Math.floor(count * 0.95))]!;
  const worst = [...byBone].sort((x, y) => y[1] - x[1])[0];
  const levelBones = rig.levels[a.level];
  const worstBone = worst ? (rig.names[levelBones[worst[0]]!] ?? String(worst[0])) : '';
  return { meanL1: sum / count, p95L1, maxL1, worstBone };
}
