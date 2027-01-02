import { describe, expect, it } from 'vitest';
import * as THREE from 'three/webgpu';
import {
  NpcMotion,
  armClearance,
  buildNpcMesh,
  normalizeNpcRecipe,
  resolveNpc,
  HUMANOID
} from '../src/library';
import { buildFrame } from '../src/library/rig/Frame';
import {
  NpcObject,
  applyClothInside,
  applySkirtDrape,
  clothInsideFactor,
  createSkirtBinding
} from '../src/library/three';
import { float, vec3 } from 'three/tsl';

describe('Ara-inspired procedural improvements', () => {
  it('computes finite, bounded body-clearance arm hang across builds and races', () => {
    const slimDna = resolveNpc(normalizeNpcRecipe({ npcId: 'clear-slim', race: 'elf', overrides: { body: { build: -0.6, belly: 0, muscle: 0.2 } } }));
    const bulkyDna = resolveNpc(normalizeNpcRecipe({ npcId: 'clear-bulky', race: 'dwarf', overrides: { body: { build: 0.8, belly: 0.8, muscle: 0.9 }, wear: { top: 'plate' } } }));

    const slimMesh = buildNpcMesh(slimDna, 'near');
    const bulkyMesh = buildNpcMesh(bulkyDna, 'near');
    const slimBerth = armClearance(slimMesh, buildFrame(slimDna.body));
    const bulkyBerth = armClearance(bulkyMesh, buildFrame(bulkyDna.body));

    expect(Number.isFinite(slimBerth)).toBe(true);
    expect(Number.isFinite(bulkyBerth)).toBe(true);
    expect(slimBerth).toBeGreaterThanOrEqual(0);
    expect(bulkyBerth).toBeLessThanOrEqual(0.42);
    expect(bulkyBerth).toBeGreaterThanOrEqual(slimBerth);

    // Works across all LOD levels.
    for (const level of ['near', 'middle', 'far'] as const) {
      const m = buildNpcMesh(bulkyDna, level);
      const b = armClearance(m, buildFrame(bulkyDna.body));
      expect(Number.isFinite(b)).toBe(true);
      expect(b).toBeGreaterThan(0);
    }

    // NpcMotion accepts optional mesh without breaking deterministic evaluation.
    const motionWithMesh = new NpcMotion(bulkyDna, bulkyMesh);
    const pose = motionWithMesh.at({ clip: 'idle', time: 0.25 });
    expect(pose.turns.every(Number.isFinite)).toBe(true);
  });

  it('builds cloth-inside and skirt-drape TSL nodes and tracks leg capsules on skirted NPCs', () => {
    const factor = clothInsideFactor(0.42);
    expect(factor).toBeDefined();

    const inside = applyClothInside(float(1), vec3(0.5, 0.2, 0.1), vec3(0.1), float(0.8));
    expect(inside.color).toBeDefined();
    expect(inside.sheen).toBeDefined();
    expect(inside.roughness).toBeDefined();

    const mat = applySkirtDrape(new THREE.MeshPhysicalNodeMaterial());
    expect(mat.positionNode).toBeTruthy();

    const robedDna = resolveNpc(normalizeNpcRecipe({ npcId: 'skirt-drape-test', race: 'human', overrides: { wear: { top: 'robe' } } }));
    const mesh = buildNpcMesh(robedDna, 'near');
    const binding = createSkirtBinding(HUMANOID, 'near', 1, true);
    expect(binding).not.toBeNull();

    const npc = new NpcObject(robedDna, mesh);
    const capsules = npc.mesh.userData.npcLegCapsules as { lHip: THREE.Vector3; lKnee: THREE.Vector3; radii: THREE.Vector4 } | undefined;
    expect(capsules).toBeDefined();
    expect(capsules!.radii.w).toBe(1);
    const idleKneeZ = capsules!.lKnee.z;
    npc.hold('run', 0.25);
    expect(Math.abs(capsules!.lKnee.z - idleKneeZ)).toBeGreaterThan(0.01);
    npc.dispose();
  });
});
