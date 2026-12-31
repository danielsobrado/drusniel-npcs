import { usesAnatomy } from '../NpcRecipe';
import { speech } from '../face/speech';
import { followThrough } from '../motion/secondary';
import art from '../../config/appearance.generated.json';
import * as THREE from 'three/webgpu';
import { moverOf, skeletonOf, type BeingDna } from '../Being';
import { shareOf } from '../motion/Mover';
import { NpcMotion } from '../motion/NpcMotion';
import { restOffsets } from '../rig/Frame';

const STEPS: Readonly<Record<string, number>> = { idle: 28, run: 20, talk: 60, pray: 20, eat: 40 };

/** The movements of somebody as clips of Three.js, for an AnimationMixer or a file. They loop, but for those that are done once. */
export function createNpcClips(dna: BeingDna, wanted?: readonly string[], morphs?: Readonly<Record<string, number>>): THREE.AnimationClip[] {
  const motion = moverOf(dna);
  const { rig, joints } = skeletonOf(dna);
  const rest = restOffsets(joints, rig).subarray(rig.hips * 3, rig.hips * 3 + 3);
  return motion.clips.filter((clip) => wanted?.includes(clip) ?? true).map((clip) => {
    const seconds = motion.seconds(clip);
    const detailed = 'appearance' in dna && dna.appearance && motion instanceof NpcMotion ? motion : undefined;
    const steps = Math.max(STEPS[clip] ?? 24, detailed ? Math.ceil(seconds * art.motion.samplesPerSecond) : 0);
    const phases = Array.from({ length: steps + 1 }, (_, i) => i/steps);
    if (clip === 'hammer' && 'appearance' in dna && dna.appearance) {
      for (const mark of [art.motion.anticipation, art.motion.impact, art.motion.rebound]) if (!phases.includes(mark)) phases.push(mark);
      phases.sort((a,b) => a-b);
    }
    const times = Float32Array.from(phases, p => p*seconds);
    // The last pose is the first again, breath and all.
    const clock = phases.map(p => detailed ? shareOf(motion,clip,p)*seconds : 0);
    const poses = phases.map((p,i) => motion.at({ periodic:true, clip, time: clock[i]!, phase: shareOf(motion,clip,p) }));
    const tracks: THREE.KeyframeTrack[] = rig.names.map((name, bone) => new THREE.QuaternionKeyframeTrack(`${name}.quaternion`, times, poses.flatMap(({ turns }) => [...turns.subarray(bone * 4, bone * 4 + 4)])));
    tracks.push(new THREE.VectorKeyframeTrack('Hips.position', times, poses.flatMap(({ hip }) => [0, 1, 2].map((k) => rest[k]! + hip[k]!))));
    if (poses[0]?.jawSlide !== undefined) {
      const jaw = rig.index('Jaw');
      const offset = restOffsets(joints,rig).subarray(jaw*3,jaw*3+3);
      tracks.push(new THREE.VectorKeyframeTrack('Jaw.position',times,poses.flatMap(pose =>
        [offset[0]!,offset[1]!,offset[2]! + (pose.jawSlide ?? 0)])));
    }
    if (detailed && morphs && Object.keys(morphs).length) {
      const weights = clock.flatMap(t => {
        const row = Array<number>(Object.keys(morphs).length).fill(0);
        if (morphs.tied !== undefined) row[morphs.tied] = followThrough(clip,t/seconds,art.motion.braidDamping);
        if (morphs.blink !== undefined) row[morphs.blink] = detailed.closure(t,undefined);
        if (clip === 'talk') {
          const voice = 'appearance' in dna && usesAnatomy(dna.appearance?.revision)
            ? speech(dna.appearance.identity ?? String(dna.seed),t) : undefined;
          const cycle = Math.sin(t*10);
          if (morphs.round !== undefined) row[morphs.round] = voice?.round ?? Math.max(0,cycle)*0.46;
          if (morphs.wide !== undefined) row[morphs.wide] = voice?.wide ?? Math.max(0,-cycle)*0.42;
        }
        return row;
      });
      tracks.push(new THREE.NumberKeyframeTrack('body.morphTargetInfluences',times,weights));
    }
    return new THREE.AnimationClip(clip, seconds, tracks).optimize();
  });
}
