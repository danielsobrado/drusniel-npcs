import * as THREE from 'three/webgpu';
import { moverOf, skeletonOf, type BeingDna } from '../Being';
import { restOffsets } from '../rig/Frame';

const STEPS: Readonly<Record<string, number>> = { idle: 28, run: 20, talk: 60, pray: 20, eat: 40 };

/** The movements of somebody as clips of Three.js, for an AnimationMixer or a file. They loop. */
export function createNpcClips(dna: BeingDna, wanted?: readonly string[]): THREE.AnimationClip[] {
  const motion = moverOf(dna);
  const { rig, joints } = skeletonOf(dna);
  const rest = restOffsets(joints, rig).subarray(rig.hips * 3, rig.hips * 3 + 3);
  return motion.clips.filter((clip) => wanted?.includes(clip) ?? true).map((clip) => {
    const steps = STEPS[clip] ?? 24;
    const seconds = motion.seconds(clip);
    const times = Float32Array.from({ length: steps + 1 }, (_, i) => (i / steps) * seconds);
    // The last pose is the first again, breath and all.
    const poses = Array.from(times, (_, i) => motion.at({ clip, time: 0, phase: (i % steps) / steps }));
    const tracks: THREE.KeyframeTrack[] = rig.names.map((name, bone) => new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, times, poses.flatMap(({ turns }) => [...turns.subarray(bone * 4, bone * 4 + 4)])));
    tracks.push(new THREE.VectorKeyframeTrack('Hips.position', times, poses.flatMap(({ hip }) => [0, 1, 2].map((k) => rest[k]! + hip[k]!))));
    return new THREE.AnimationClip(clip, seconds, tracks).optimize();
  });
}
