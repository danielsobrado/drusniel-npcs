import * as THREE from 'three/webgpu';
import type { NpcDna } from '../NpcDna';
import { NPC_CLIPS, type NpcClip } from '../motion/clips';
import { NpcMotion } from '../motion/NpcMotion';
import { NPC_BONES } from '../rig/bones';
import { buildFrame, restOffsets } from '../rig/Frame';

const STEPS: Readonly<Record<NpcClip, number>> = { idle: 28, guard: 24, walk: 24, run: 20, talk: 60, hammer: 24, tend: 24, pray: 20 };

/** The movements of somebody as clips of Three.js, for an AnimationMixer or a file. They loop. */
export function createNpcClips(dna: NpcDna, names: readonly NpcClip[] = NPC_CLIPS): THREE.AnimationClip[] {
  const motion = new NpcMotion(dna);
  const hips = NPC_BONES.indexOf('Hips');
  const rest = restOffsets(buildFrame(dna.body).joints).subarray(hips * 3, hips * 3 + 3);
  return names.map((clip) => {
    const steps = STEPS[clip];
    const seconds = motion.seconds(clip);
    const times = Float32Array.from({ length: steps + 1 }, (_, i) => (i / steps) * seconds);
    // The last pose is the first again, breath and all.
    const poses = Array.from(times, (_, i) => motion.at({ clip, time: 0, phase: (i % steps) / steps }));
    const tracks: THREE.KeyframeTrack[] = NPC_BONES.map((name, bone) => new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, times, poses.flatMap(({ turns }) => [...turns.subarray(bone * 4, bone * 4 + 4)])));
    tracks.push(new THREE.VectorKeyframeTrack('Hips.position', times, poses.flatMap(({ hip }) => [0, 1, 2].map((k) => rest[k]! + hip[k]!))));
    return new THREE.AnimationClip(clip, seconds, tracks).optimize();
  });
}
