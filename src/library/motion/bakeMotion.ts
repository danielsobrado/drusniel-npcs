import type { NpcDna } from '../NpcDna';
import { buildFrame } from '../rig/Frame';
import { LEVEL_BONES } from '../rig/bones';
import { NPC_CLIPS, type NpcClip } from './clips';
import { NpcMotion } from './NpcMotion';
import { skinRows } from './skin';

/** Moments kept of every clip. What is between two of them is mixed as it is drawn. */
export const BAKED_FRAMES = 32;
export const BAKED_ROWS = BAKED_FRAMES * NPC_CLIPS.length;
/** Texels to a moment: three for every bone a crowd tells apart. */
export const BAKED_TEXELS = LEVEL_BONES.middle.length * 3;

export const bakedRow = (clip: NpcClip): number => NPC_CLIPS.indexOf(clip) * BAKED_FRAMES;

/** Every clip of one person as matrices, ready to be a texture. It fits only bodies with the same joints. */
export function bakeMotion(dna: NpcDna): Float32Array {
  const { joints } = buildFrame(dna.body);
  const motion = new NpcMotion(dna);
  const out = new Float32Array(BAKED_ROWS * BAKED_TEXELS * 4);
  NPC_CLIPS.forEach((clip) => {
    for (let frame = 0; frame < BAKED_FRAMES; frame += 1) {
      skinRows(joints, motion.at({ clip, time: 0, phase: frame / BAKED_FRAMES }), LEVEL_BONES.middle, out, (bakedRow(clip) + frame) * BAKED_TEXELS * 4);
    }
  });
  return out;
}
