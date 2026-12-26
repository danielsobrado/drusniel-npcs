import { normalizeNpcRecipe, type NpcRecipeInput } from '../NpcRecipe';
import { buildNpcMesh } from '../NpcMesh';
import { resolveNpc } from '../resolveNpc';
import type { NpcLevel } from '../rig/bones';
import { NpcObject, type NpcObjectOptions } from './NpcObject';

export interface CreateNpcOptions extends NpcObjectOptions {
  readonly level?: NpcLevel;
}

/** Somebody at once, on this thread: some 90 ms from near by. `createNpcBuilder` does the same without holding up a frame. */
export function createNpc(recipe: NpcRecipeInput, { level = 'near', ...options }: CreateNpcOptions = {}): NpcObject {
  const dna = resolveNpc(normalizeNpcRecipe(recipe));
  return new NpcObject(dna, buildNpcMesh(dna, level), options);
}
