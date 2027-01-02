import { describe, expect, it } from 'vitest';
import {
  auditSkinning,
  buildMesh,
  checkRig,
  compareSkinWeights,
  packSkinWeights,
  refineSkinWeights,
  resolveBeing,
  skeletonOf,
  unpackSkinWeights
} from '../src/library';

describe('SkinTokens geometric distillation', () => {
  it('smooths intra-chart skin transitions without breaking rig invariants or bleeding across parts', () => {
    for (const recipe of [
      { npcId: 'st-test-smith', race: 'human' as const, context: { profession: 'smith' as const } },
      { npcId: 'st-test-rakhnid', race: 'rakhnid' as const },
      { creatureId: 'st-test-drake', kind: 'drake' as const }
    ]) {
      const dna = resolveBeing(recipe);
      const { rig, joints } = skeletonOf(dna);
      const mesh = buildMesh(dna, 'near');
      const refined = refineSkinWeights(mesh, rig);

      expect(checkRig(refined, joints, rig)).toEqual([]);
      const before = auditSkinning(mesh, rig);
      const after = auditSkinning(refined, rig);

      expect(after.smoothness).toBeLessThanOrEqual(before.smoothness + 1e-6);
      expect(after.noiseRate).toBeLessThanOrEqual(before.noiseRate + 1e-6);
      expect(after.score).toBeGreaterThanOrEqual(0);
      expect(after.score).toBeLessThanOrEqual(100);

      const diff = compareSkinWeights(mesh, refined, rig);
      expect(Number.isFinite(diff.meanL1)).toBe(true);
      expect(diff.maxL1).toBeLessThan(2);
    }
  });

  it('quantizes and unpacks 4-bone skin weights with exact sum-to-255 and <0.005 error', () => {
    const dna = resolveBeing({ npcId: 'st-pack', race: 'dwarf' });
    const mesh = buildMesh(dna, 'middle');
    const packed = packSkinWeights(mesh.skinWeight);
    expect(packed.byteLength).toBe(mesh.skinWeight.length);

    for (let i = 0; i < packed.length; i += 4) {
      expect(packed[i]! + packed[i + 1]! + packed[i + 2]! + packed[i + 3]!).toBe(255);
    }

    const unpacked = unpackSkinWeights(packed);
    let maxErr = 0;
    for (let i = 0; i < unpacked.length; i += 1) {
      maxErr = Math.max(maxErr, Math.abs(unpacked[i]! - mesh.skinWeight[i]!));
    }
    expect(maxErr).toBeLessThan(0.005);
  });
});
