import { isCreature, type BeingDna } from './Being';
import type { CreatureDna } from './creatures/CreatureDna';
import { CREATURE_FORMS } from './creatures/CreatureDna';
import type { NpcDna } from './NpcDna';
import { NPC_PATTERNS } from './catalog';
import { linearOf } from './color';
import { ZONE, type Zone } from './body/MeshDraft';

/** Numbers of four that say how somebody looks: a colour and a roughness for every zone, then wear and age. */
export const LOOK_AGE = 19;
export const LOOK_MARKS = 20;
export const LOOK_TEXELS = 21;

const ROUGH: Readonly<Record<Zone, number>> = {
  skin: 0.56, hair: 0.62, main: 0.86, second: 0.84, trim: 0.7, leather: 0.6, metal: 0.36, wood: 0.7, eye: 0.08, iris: 0.05, dark: 0.34, glow: 0.4, straw: 0.82, linen: 0.9,
  fur: 0.74, under: 0.78, scale: 0.46, membrane: 0.55, horn: 0.42
};
const FIXED: Readonly<Record<Zone, string>> = {
  skin: '#8a6a58', hair: '#3a2a1e', iris: '#5a4030', main: '#6a5a48', second: '#6a5a48', trim: '#6a5a48', leather: '#5a4030', metal: '#8a8a8a',
  wood: '#7a5a3a', eye: '#cdc4b8', dark: '#120e0d', glow: '#ffca78', straw: '#c8a460', linen: '#cdbf9f',
  fur: '#7a6a58', under: '#b8a88e', scale: '#5a5a48', membrane: '#7a5248', horn: '#b8a888'
};

interface Looks {
  readonly colours: Readonly<Partial<Record<Zone, string>>>;
  readonly age: readonly [number, number, number, number];
  readonly marks: readonly [number, number, number, number];
}

/** A weaver's bristles and a serpent's scales have the colour of their skin. */
const ofPerson = ({ palette, cloth, skin, seed, body }: NpcDna): Looks => ({
  colours: body.form ? { ...palette, fur: palette.skin, scale: palette.skin } : palette,
  age: [skin.wrinkles, cloth.wear, cloth.dirt * body.height, seed],
  marks: [skin.freckles, skin.scars, NPC_PATTERNS.indexOf(cloth.pattern), cloth.patternSize]
});

/** A creature wears no cloth: in the place of its wear stands its height, which its markings are measured by. */
const ofCreature = ({ palette, hide, form, seed, body }: CreatureDna): Looks => ({
  colours: { fur: palette.coat, scale: palette.coat, under: palette.belly, hair: palette.mark, skin: palette.skin, horn: palette.horn, iris: palette.eye, membrane: palette.wing },
  age: [form.coat === 'wool' ? 1 : 0, body.height, hide.dirt * body.height, seed],
  marks: [0, hide.scars, CREATURE_FORMS.pattern.indexOf(form.pattern), hide.patternSize]
});

export function lookTexels(dna: BeingDna): Float32Array {
  const texels = new Float32Array(LOOK_TEXELS * 4);
  const { colours, age, marks } = isCreature(dna) ? ofCreature(dna) : ofPerson(dna);
  for (const zone of Object.keys(ZONE) as Zone[]) {
    const [r, g, b] = linearOf(colours[zone] ?? FIXED[zone]);
    texels.set([r, g, b, ROUGH[zone]], ZONE[zone] * 4);
  }
  texels.set(age, LOOK_AGE * 4);
  texels.set(marks, LOOK_MARKS * 4);
  return texels;
}
