import { buildMesh, isCreature, resolveBeing, type BeingDna } from '../Being';
import type { CreatureRecipeInput } from '../creatures/CreatureRecipe';
import type { NpcMesh } from '../NpcMesh';
import type { NpcRecipeInput } from '../NpcRecipe';
import type { NpcLevel } from '../rig/bones';
import type { NpcObjectOptions } from './BeingObject';
import { CreatureObject } from './CreatureObject';
import { NpcObject } from './NpcObject';

export interface CreateNpcOptions extends NpcObjectOptions {
  readonly level?: NpcLevel;
}

/** What stands on stage for a recipe: a person's or a creature's. */
export type ObjectOf<Recipe> = Recipe extends CreatureRecipeInput ? CreatureObject : NpcObject;

export const stage = (dna: BeingDna, mesh: NpcMesh, options?: NpcObjectOptions): NpcObject | CreatureObject => (isCreature(dna) ? new CreatureObject(dna, mesh, options) : new NpcObject(dna, mesh, options));

/** Somebody at once, on this thread: some 90 ms from near by. `createNpcBuilder` does the same without holding up a frame. */
export function createNpc<Recipe extends NpcRecipeInput | CreatureRecipeInput>(recipe: Recipe, { level = 'near', ...options }: CreateNpcOptions = {}): ObjectOf<Recipe> {
  const dna = resolveBeing(recipe);
  return stage(dna, buildMesh(dna, level), options) as ObjectOf<Recipe>;
}
