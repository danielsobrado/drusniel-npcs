import { moverOf, skeletonOf, type BeingDna } from '../Being';
import type { Rig } from '../rig/Rig';
import type { Mover } from './Mover';
import { skinDualQuats } from './skin';

/** Moments kept of every clip. What is between two of them is mixed as it is drawn. */
export const BAKED_FRAMES = 32;
export const bakedRows = (mover: Mover): number => BAKED_FRAMES * (mover.clips.length + Number(!!mover.locomotion));
/** Texels to a moment: two RGBA texels (8 floats, 2x4 dual quaternion) for every bone a crowd tells apart. */
export const bakedTexels = (rig: Rig): number => rig.levels.middle.length * 2;

export function bakedRow({ clips }: Mover, clip: string): number {
  const at = clips.indexOf(clip);
  if (at < 0) throw new Error(`This body has no clip "${clip}": ${clips.join(', ')}.`);
  return at * BAKED_FRAMES;
}

/** Every clip of one body as 2x4 dual quaternions, ready to be a texture. It fits only bodies with the same joints. */
export function bakeMotion(dna: BeingDna): Float32Array {
  const { joints, rig } = skeletonOf(dna);
  const mover = moverOf(dna);
  const texels = bakedTexels(rig);
  const shared = (clip: string, frame: number): number => frame / (mover.once?.has(clip) ? BAKED_FRAMES - 1 : BAKED_FRAMES);
  const out = new Float32Array(bakedRows(mover) * texels * 4);
  mover.clips.forEach((clip) => {
    const duration = 'appearance' in dna && dna.appearance ? mover.seconds(clip) : 0;
    for (let frame = 0; frame < BAKED_FRAMES; frame += 1) {
      skinDualQuats(joints, mover.at({ periodic:true, clip, time: duration * shared(clip, frame), phase: shared(clip, frame) }), rig.levels.middle, out, (bakedRow(mover, clip) + frame) * texels * 4, rig);
    }
  });
  if (mover.locomotion) {
    const speed=mover.locomotion.speeds.sprint;
    const duration=1/mover.stepRate('run',speed);
    const start=bakedRows(mover)-BAKED_FRAMES;
    for (let i=0;i<BAKED_FRAMES;i++) {
      const phase=i/BAKED_FRAMES;
      skinDualQuats(joints,mover.at({ periodic:true,clip:'run',speed,phase,time:duration*phase}),rig.levels.middle,out,(start+i)*texels*4,rig);
    }
  }
  return out;
}
