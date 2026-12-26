import { buildNpcMesh } from './NpcMesh';
import { parseNpcRecipe } from './NpcRecipe';
import type { NpcParts, NpcRequest } from './npcMessages';
import { bakeMotion } from './motion/bakeMotion';
import { resolveNpc } from './resolveNpc';

/** What a request asks for, on whichever thread it is called. */
export function buildParts({ recipe, levels, motion }: Omit<NpcRequest, 'id'>): NpcParts {
  const dna = resolveNpc(parseNpcRecipe(recipe));
  return { meshes: levels.map((level) => buildNpcMesh(dna, level)), motion: motion ? bakeMotion(dna) : null };
}
