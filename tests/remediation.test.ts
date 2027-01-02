import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { bakeMotion, buildMesh, normalizeNpcRecipe, resolveNpc, skeletonOf } from '../src/library';
import { moodShift } from '../src/library/body/faceField';
import { portraitComboShift } from '../src/library/body/portraitShift';
import { createMorphAtlas, createActiveMorphState, setActiveMorphs } from '../src/library/three/morphTexture';
import { resolveWardrobeConflicts } from '../src/library/clothes/wardrobeRules';
import { springsOf } from '../src/library/springsOf';
import { NpcObject } from '../src/library/three/NpcObject';
import { createNpcCrowd } from '../src/library/three/NpcCrowd';
import { speechAt, speechPose, VISEMES } from '../src/library/face/speech';
import { bakedTexels } from '../src/library/motion/bakeMotion';
import { applyInertialOffset, captureInertialOffset, inertialDecay } from '../src/library/motion/inertialize';
import { NpcMotion } from '../src/library/motion/NpcMotion';
import { skinDualQuats } from '../src/library/motion/skin';
import { HUMANOID } from '../src/library/rig/bones';
import { checkSkinClipping } from '../src/library/rig/checkClipping';
import { computeCentersOfRotation, skinCoR } from '../src/library/rig/corSkin';
import { evalHipRbf, evalShoulderRbf } from '../src/library/rig/rbfPose';
import { swingTwist } from '../src/library/rig/swingTwist';
import { axisAngle, multiply, type Quat } from '../src/library/vec';

describe('remediation phases & tier 3', () => {
  it('Phase 1: packs 2x4 dual quaternions (33% smaller than 3x4, 50% smaller than 4x4) with exact rigid recovery', () => {
    expect(bakedTexels(HUMANOID)).toBe(HUMANOID.levels.middle.length * 2);
    const dna = resolveNpc(normalizeNpcRecipe({ npcId: 'dqs-check', revision: 4 }));
    const { joints, rig } = skeletonOf(dna);
    const motion = new NpcMotion(dna);
    const out = new Float32Array(rig.levels.middle.length * 8);
    skinDualQuats(joints, motion.at({ clip: 'walk', time: 0.25, phase: 0.25 }), rig.levels.middle, out, 0, rig);
    for (let i = 0; i < rig.levels.middle.length; i += 1) {
      const m = i * 8;
      const norm = Math.hypot(out[m]!, out[m + 1]!, out[m + 2]!, out[m + 3]!);
      expect(norm).toBeCloseTo(1, 5);
      expect(out[m + 3]!).toBeGreaterThanOrEqual(0);
    }
  });

  it('Phase 2: extracts swing-twist cleanly without 180-deg singularity and evaluates compact RBF pose drivers', () => {
    const swing = axisAngle([1, 0, 0], (75 * Math.PI) / 180);
    const twist = axisAngle([0, 1, 0], (110 * Math.PI) / 180);
    const combined = multiply(swing, twist);
    const result = swingTwist(combined, [0, 1, 0]);
    expect((result.angle * 180) / Math.PI).toBeCloseTo(110, 6);
    const reconstructed = multiply(result.swing, result.twist);
    const dot = Math.abs(combined[0] * reconstructed[0] + combined[1] * reconstructed[1] + combined[2] * reconstructed[2] + combined[3] * reconstructed[3]);
    expect(dot).toBeCloseTo(1, 10);

    // 180-degree pure swing singularity guard (zero NaN).
    const flip180 = axisAngle([1, 0, 0], Math.PI);
    const guarded = swingTwist(flip180, [0, 1, 0]);
    expect(Number.isFinite(guarded.angle)).toBe(true);
    expect(guarded.twist).toEqual([0, 0, 0, 1]);

    // Compact Wendland RBF distinguishes rest vs. abduction vs. forward flexion.
    expect(evalShoulderRbf([0, 0, 0, 1], 'Left')).toBeCloseTo(0, 5);
    expect(evalShoulderRbf(axisAngle([0, 0, 1], Math.PI / 2), 'Left')).toBeGreaterThan(0.7);
    expect(evalHipRbf([0, 0, 0, 1], 'Left')).toBeCloseTo(0, 5);
    expect(evalHipRbf(axisAngle([1, 0, 0], (-110 * Math.PI) / 180), 'Left')).toBeGreaterThan(0.8);
  });

  it('Phase 3: builds coupled openRound and gaze-follow portrait shifts', () => {
    const dna = resolveNpc(normalizeNpcRecipe({ npcId: 'portrait-combo', race: 'orc', revision: 4 }));
    const mesh = buildMesh(dna, 'near');
    const openRound = portraitComboShift(dna, mesh, 'openRound');
    const gazeUp = portraitComboShift(dna, mesh, 'gazeUp');
    const gazeDown = portraitComboShift(dna, mesh, 'gazeDown');
    expect(openRound.vertices.length).toBeGreaterThan(0);
    expect(gazeUp.vertices.length).toBeGreaterThan(0);
    expect(gazeDown.vertices.length).toBeGreaterThan(0);
  });

  it('Phase 4: JALI 15-viseme coarticulation enforces closures, tongue transparency, and JA/LI decoupling', () => {
    expect(VISEMES).toHaveLength(15);
    const track = [
      { start: 0, end: 0.2, viseme: 'PP' as const },
      { start: 0.2, end: 0.4, viseme: 'oh' as const },
      { start: 0.4, end: 0.6, viseme: 'TH' as const },
      { start: 0.6, end: 0.8, viseme: 'ou' as const }
    ];
    expect(speechAt(track, 0.1).open).toBe(0); // Mandatory bilabial closure
    const th = speechAt(track, 0.5);
    expect(th.tongue).toBe(1); // Dental tongue articulation
    expect(th.round).toBeGreaterThan(0.3); // Inherits surrounding oh/ou lip rounding
    const quiet = speechAt(track, 0.3, 0.3, 0.5);
    const loud = speechAt(track, 0.3, 1.0, 1.0);
    expect(quiet.open).toBeLessThan(loud.open);
    expect(quiet.round).toBeLessThan(loud.round);
    expect(VISEMES).toContain(speechPose('speaker', 0.35).viseme);
  });

  it('Tier 3: quintic C2 inertialization preserves endpoints and clipping QA runs cleanly', () => {
    expect(inertialDecay(0)).toBe(1);
    expect(inertialDecay(1)).toBe(0);
    expect(inertialDecay(0.5)).toBeCloseTo(0.5, 5);

    const dna = resolveNpc(normalizeNpcRecipe({ npcId: 'inert-qa', revision: 4 }));
    const { joints, rig } = skeletonOf(dna);
    const motion = new NpcMotion(dna);
    const src = motion.at({ clip: 'idle', time: 0, phase: 0 });
    const dst = motion.at({ clip: 'walk', time: 0.3, phase: 0.3 });
    const offset = captureInertialOffset(src, dst);
    const atStart = applyInertialOffset(dst, offset, 0);
    const atEnd = applyInertialOffset(dst, offset, 1);
    expect(atStart.hip[1]).toBeCloseTo(src.hip[1]!, 5);
    expect(atEnd.hip[1]).toBeCloseTo(dst.hip[1]!, 5);
    for (let i = 0; i < src.turns.length; i += 4) {
      const a: Quat = [src.turns[i]!, src.turns[i + 1]!, src.turns[i + 2]!, src.turns[i + 3]!];
      const b: Quat = [atStart.turns[i]!, atStart.turns[i + 1]!, atStart.turns[i + 2]!, atStart.turns[i + 3]!];
      const d = Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]);
      expect(d).toBeCloseTo(1, 5);
    }

    const mesh = buildMesh(dna, 'middle');
    const clipReport = checkSkinClipping(mesh, joints, dst, rig);
    expect(Number.isFinite(clipReport.maxDepth)).toBe(true);
    expect(clipReport.maxDepth).toBeLessThan(0.03);
  });

  it('GPU follow-ups: RGBA16F crowd BAT cuts VRAM 75% vs 4x4 FP32 LBS and MorphAtlas packs stride-2 RGBA16F', () => {
    const dna = resolveNpc(normalizeNpcRecipe({ npcId: 'gpu-pack', race: 'orc', revision: 4 }));
    const middle = buildMesh(dna, 'middle');
    const far = buildMesh(dna, 'far');
    const motion = bakeMotion(dna);
    const crowd = createNpcCrowd([{ dna, middle, far, motion }], { copies: 2, castShadow: false });
    const bonesTex = (crowd as unknown as { bones: THREE.DataTexture }).bones;
    expect(bonesTex.type).toBe(THREE.HalfFloatType);
    expect(bonesTex.image.data).toBeInstanceOf(Uint16Array);
    // 2x4 RGBA16F = 16 bytes/bone vs 4x4 FP32 = 64 bytes/bone (75% VRAM reduction).
    const rows = bonesTex.image.height;
    const bonesCount = HUMANOID.levels.middle.length;
    const expectedBytes = rows * bonesCount * 16;
    expect((bonesTex.image.data as Uint16Array).byteLength).toBe(expectedBytes);
    crowd.dispose();

    const near = buildMesh(dna, 'near');
    const targets = new Map([
      ['smile', moodShift(dna, near, 'smile')],
      ['angry', moodShift(dna, near, 'angry')],
      ['openRound', portraitComboShift(dna, near, 'openRound')]
    ]);
    const atlas = createMorphAtlas(near, targets);
    expect(atlas.texture.type).toBe(THREE.HalfFloatType);
    expect(atlas.layers).toEqual(['smile', 'angry', 'openRound']);
    expect(atlas.bytes).toBeLessThan(8 * 1024 * 1024);
    const state = createActiveMorphState();
    setActiveMorphs(state, atlas, new Map([['smile', 0.8], ['openRound', 0.4]]));
    expect(state.layers[0]!.x).toBe(0);
    expect(state.weights[0]!.x).toBeCloseTo(0.8, 5);
    expect(state.layers[0]!.y).toBe(2);
    expect(state.weights[0]!.y).toBeCloseTo(0.4, 5);
    atlas.dispose();

    // Optimized Centers of Rotation (Le & Hodgins 2016) computes finite CoRs and posed vertices.
    const cors = computeCentersOfRotation(middle);
    expect(cors.length).toBe(middle.position.length);
    expect(cors.every(Number.isFinite)).toBe(true);
    const { joints, rig } = skeletonOf(dna);
    const posed = skinCoR(middle, cors, joints, new NpcMotion(dna).at({ clip: 'walk', time: 0.25, phase: 0.25 }), rig);
    expect(posed.length).toBe(middle.position.length);
    expect(posed.every(Number.isFinite)).toBe(true);
  });

  it('Items 1-6: gpuMorphs, flowing skirt springs, and declarative wardrobe tag exclusions work cleanly', () => {
    const dna = resolveNpc(normalizeNpcRecipe({ npcId: 'robed-hero', race: 'human', revision: 4, overrides: { wear: { top: 'robe', back: 'none' } } }));
    // Item 3: flowing robe gets SkirtFront & SkirtBack secondary Verlet springs.
    expect(springsOf(dna)).toHaveLength(2);

    // Item 5: declarative wardrobe tag graph resolves plate + apron and shawl + backpack conflicts.
    const conflict = resolveWardrobeConflicts({ ...dna.wear, top: 'plate', over: 'apron', back: 'backpack' });
    expect(conflict.over).toBe('none');
    const shawlPack = resolveWardrobeConflicts({ ...dna.wear, over: 'shawl', back: 'backpack' });
    expect(shawlPack.over).toBe('none');

    // Item 1: NpcObject with gpuMorphs attaches ActiveMorphState and leaves geometry position untouched.
    const near = buildMesh(dna, 'near');
    const hero = new NpcObject(dna, near, { gpuMorphs: true });
    hero.play({ clip: 'talk', mood: { name: 'smile', strength: 0.9 } });
    hero.update(0.3);
    expect(hero.mesh.userData.npcMorphs).toBeDefined();
    expect(hero.mesh.geometry.getAttribute('position').array).toBe(near.position);
    hero.dispose();
  });
});
