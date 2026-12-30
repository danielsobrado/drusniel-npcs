import realism from '../config/realism.generated.json';
import locomotion from '../config/locomotion.generated.json';
import { uvVersion } from '../config/materials.generated.json';
import { resolveBeing, type BeingDna, type BeingRecipeInput } from './Being';
import type { NpcLevel } from './rig/bones';
import { shapeKey } from './shapeKey';

/** Whether a body is made by the realistic generator, whose own versions count too. */
export const isRealistic = (dna: BeingDna): boolean => 'appearance' in dna && dna.appearance?.revision === 4;

/** The key of the numbers a builder makes, for somebody who is resolved already. */
export function keyOfBody(dna: BeingDna, levels: readonly NpcLevel[], motion: boolean, dialogue: boolean): string {
  return JSON.stringify([uvVersion, levels, motion, shapeKey(dna), ...(isRealistic(dna) ? [realism.version, locomotion.version, dialogue] : [])]);
}

/**
 * What `NpcBuilder` keeps a body by: its shape, its levels and the versions both depend on. Equal keys, equal numbers, whatever the
 * colours. A crowd's look is `bodyKey(recipe, ['middle', 'far'], true)`. A body built with `dialogue` has a key of its own.
 */
export function bodyKey(recipe: BeingRecipeInput, levels: readonly NpcLevel[], motion = false): string {
  return keyOfBody(resolveBeing(recipe), levels, motion, false);
}
