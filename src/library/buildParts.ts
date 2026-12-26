import { buildMesh, parseBeing, resolveBeing } from './Being';
import type { NpcParts, NpcRequest } from './npcMessages';
import { bakeMotion } from './motion/bakeMotion';

/** What a request asks for, on whichever thread it is called. */
export function buildParts({ recipe, levels, motion }: Omit<NpcRequest, 'id'>): NpcParts {
  const dna = resolveBeing(parseBeing(recipe));
  return { meshes: levels.map((level) => buildMesh(dna, level)), motion: motion ? bakeMotion(dna) : null };
}
