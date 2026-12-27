import { isCreature, type BeingDna } from './Being';

/** What the shape of a body and its movements follow from. Colours, wear and hides are only painted on. */
export function shapeKey(dna: BeingDna): string {
  if (isCreature(dna)) {
    const { palette, hide, ...shape } = dna;
    return JSON.stringify(shape);
  }
  const { palette, cloth, skin, ...shape } = dna;
  return JSON.stringify(shape);
}
