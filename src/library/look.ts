import type { NpcDna } from './NpcDna';
import { NPC_PATTERNS } from './catalog';
import { linearOf } from './color';
import { ZONE, type Zone } from './body/MeshDraft';

/** Numbers of four that say how somebody looks: a colour and a roughness for every zone, then wear and age. */
export const LOOK_TEXELS = 16;
export const LOOK_AGE = 14;
export const LOOK_MARKS = 15;

const ROUGH: Readonly<Record<Zone, number>> = { skin: 0.56, hair: 0.5, main: 0.86, second: 0.84, trim: 0.7, leather: 0.6, metal: 0.36, wood: 0.7, eye: 0.16, iris: 0.1, dark: 0.34, glow: 0.4, straw: 0.82, linen: 0.9 };
const FIXED = { wood: '#7a5a3a', eye: '#e2dbcf', dark: '#120e0d', glow: '#ffca78', straw: '#c8a460', linen: '#cdbf9f' } as const;

export function lookTexels(dna: NpcDna): Float32Array {
  const texels = new Float32Array(LOOK_TEXELS * 4);
  const { palette, cloth, skin, seed, body } = dna;
  const colours: Readonly<Record<Zone, string>> = { ...FIXED, ...palette };
  for (const zone of Object.keys(ZONE) as Zone[]) {
    const [r, g, b] = linearOf(colours[zone]);
    texels.set([r, g, b, ROUGH[zone]], ZONE[zone] * 4);
  }
  texels.set([skin.wrinkles, cloth.wear, cloth.dirt * body.height, seed], LOOK_AGE * 4);
  texels.set([skin.freckles, skin.scars, NPC_PATTERNS.indexOf(cloth.pattern), cloth.patternSize], LOOK_MARKS * 4);
  return texels;
}
