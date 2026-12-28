import { moverOf, skeletonOf, type BeingDna } from '../Being';
import type { Rig } from '../rig/Rig';
import type { Mover } from './Mover';
import { skinRows } from './skin';

/** Moments kept of every clip. What is between two of them is mixed as it is drawn. */
export const BAKED_FRAMES = 32;
export const bakedRows = (mover: Mover): number => BAKED_FRAMES * mover.clips.length;
/** Texels to a moment: three for every bone a crowd tells apart. */
export const bakedTexels = (rig: Rig): number => rig.levels.middle.length * 3;

export function bakedRow({ clips }: Mover, clip: string): number {
  const at = clips.indexOf(clip);
  if (at < 0) throw new Error(`This body has no clip "${clip}": ${clips.join(', ')}.`);
  return at * BAKED_FRAMES;
}

/** Every clip of one body as matrices, ready to be a texture. It fits only bodies with the same joints. */
export function bakeMotion(dna: BeingDna): Float32Array {
  const { joints, rig } = skeletonOf(dna);
  const mover = moverOf(dna);
  const texels = bakedTexels(rig);
  const out = new Float32Array(bakedRows(mover) * texels * 4);
  mover.clips.forEach((clip) => {
    const duration = 'appearance' in dna && dna.appearance ? mover.seconds(clip) : 0;
    for (let frame = 0; frame < BAKED_FRAMES; frame += 1) {
      skinRows(joints, mover.at({ clip, time: duration * frame / BAKED_FRAMES, phase: frame / BAKED_FRAMES }), rig.levels.middle, out, (bakedRow(mover, clip) + frame) * texels * 4, rig);
    }
  });
  return out;
}
