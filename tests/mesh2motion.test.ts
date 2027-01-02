import * as THREE from 'three/webgpu';
import { describe, expect, it } from 'vitest';
import { HUMANOID } from '../src/library/rig/bones';
import {
  mapMesh2MotionBone,
  MESH2MOTION_BONE_MAP,
  MESH2MOTION_CLIP_IDS,
  mesh2MotionDuration,
  retargetMesh2MotionTracks,
  sampleMesh2MotionClip,
  sampleRetargetedClip
} from '../src/library/motion/mesh2motion';
import { createMesh2MotionClip, retargetThreeClip } from '../src/library/three/mesh2motionLoader';
import { axisAngle } from '../src/library/vec';

describe('Mesh2Motion retargeting adapter', () => {
  it('maps Mesh2Motion 66-bone humanoid names and prefixes onto Drusniel HUMANOID bones', () => {
    expect(mapMesh2MotionBone('pelvis')).toBe('Hips');
    expect(mapMesh2MotionBone('DEF-spine_02')).toBe('Spine1');
    expect(mapMesh2MotionBone('upperarm_l')).toBe('LeftArm');
    expect(mapMesh2MotionBone('lowerarm_r')).toBe('RightForeArm');
    expect(mapMesh2MotionBone('ball_l')).toBe('LeftToeBase');
    expect(mapMesh2MotionBone('index_01_r')).toBe('RightHandIndex1');
    expect(mapMesh2MotionBone('head_leaf')).toBeNull();
    for (const target of Object.values(MESH2MOTION_BONE_MAP)) {
      expect(HUMANOID.index(target)).toBeGreaterThanOrEqual(0);
    }
  });

  it('retargets quaternion + scale-compensated hip tracks and derives ForeArmTwist & Skirt bones', () => {
    const qHand = axisAngle([0, -1, 0], Math.PI / 2);
    const qThigh = axisAngle([1, 0, 0], -0.6);
    const clip = retargetMesh2MotionTracks(
      'm2m-walk',
      1.0,
      [
        { bone: 'pelvis', property: 'position', times: new Float32Array([0, 1]), values: new Float32Array([0, 0.95, 0, 0, 1.05, 0.2]) },
        { bone: 'hand_l', property: 'quaternion', times: new Float32Array([0, 1]), values: new Float32Array([0, 0, 0, 1, ...qHand]) },
        { bone: 'thigh_l', property: 'quaternion', times: new Float32Array([0, 1]), values: new Float32Array([0, 0, 0, 1, ...qThigh]) }
      ],
      { targetHipHeight: 0.95 * 0.5, sourceHipHeight: 0.95 }
    );

    const pose = sampleRetargetedClip(clip, 1.0, false);
    expect(pose.turns.every(Number.isFinite)).toBe(true);
    // Hip delta scaled by 0.5 (dwarf/goblin proportions).
    expect(pose.hip[1]).toBeCloseTo(0.05, 5);
    expect(pose.hip[2]).toBeCloseTo(0.1, 5);
    // ForeArmTwist automatically receives ~55% of hand axial twist around -Y.
    const twistIdx = HUMANOID.index('LeftForeArmTwist') * 4;
    const twistAngle = 2 * Math.acos(Math.min(1, Math.abs(pose.turns[twistIdx + 3]!)));
    expect(twistAngle).toBeCloseTo((Math.PI / 2) * 0.55, 2);
    // SkirtFront automatically lifts with thigh flexion.
    const skirtIdx = HUMANOID.index('SkirtFront') * 4;
    expect(Math.abs(pose.turns[skirtIdx]!)).toBeGreaterThan(0.15);
  });

  it('converts a Three.js Mesh2Motion AnimationClip into Drusniel-bound tracks', () => {
    const src = new THREE.AnimationClip('Wave', 0.5, [
      new THREE.QuaternionKeyframeTrack('upperarm_r.quaternion', [0, 0.5], [0, 0, 0, 1, 0, 0, 0.7071, 0.7071]),
      new THREE.VectorKeyframeTrack('pelvis.position', [0, 0.5], [0, 0.95, 0, 0, 1.0, 0])
    ]);
    const { clip, retargeted } = retargetThreeClip(src, { targetHipHeight: 0.95, sourceHipHeight: 0.95 });
    expect(clip.tracks.map((t) => t.name)).toEqual(['RightArm.quaternion', 'Hips.position']);
    expect(retargeted.rotations).toHaveLength(1);
    expect(retargeted.hipTrack).toBeDefined();
  });

  it('samples all 20 baked CC0 Mesh2Motion clips cleanly with proportion scaling and builds Three.js clips', () => {
    expect(MESH2MOTION_CLIP_IDS).toHaveLength(20);
    for (const id of MESH2MOTION_CLIP_IDS) {
      const dur = mesh2MotionDuration(id);
      expect(dur, id).toBeGreaterThan(0);
      const human = sampleMesh2MotionClip(id, dur * 0.5, 0.92);
      const dwarf = sampleMesh2MotionClip(id, dur * 0.5, 0.62);
      expect(human.turns.every(Number.isFinite), id).toBe(true);
      expect(human.hip.every(Number.isFinite), id).toBe(true);
      // Unit quaternions across all 55 bones.
      for (let b = 0; b < 55; b += 1) {
        const len = Math.hypot(human.turns[b * 4]!, human.turns[b * 4 + 1]!, human.turns[b * 4 + 2]!, human.turns[b * 4 + 3]!);
        expect(len, `${id}:bone${b}`).toBeCloseTo(1, 3);
      }
      // Proportion-scaled hip motion: dwarf hip displacement <= human hip displacement.
      expect(Math.abs(dwarf.hip[1]!)).toBeLessThanOrEqual(Math.abs(human.hip[1]!) + 1e-6);
      const threeClip = createMesh2MotionClip(id, 0.92);
      expect(threeClip.tracks.length, id).toBeGreaterThan(5);
    }
  });
});
