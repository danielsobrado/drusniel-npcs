import { closureShift, moodShift, NPC_MOODS } from './body/faceField';
import { buildMesh, isCreature, parseBeing, resolveBeing } from './Being';
import type { NpcParts, NpcRequest } from './npcMessages';
import { bakeMotion } from './motion/bakeMotion';

/** What a request asks for, on whichever thread it is called. */
export function buildParts({ recipe, levels, motion }: Omit<NpcRequest, 'id'>): NpcParts {
  const dna = resolveBeing(parseBeing(recipe));
  const meshes = levels.map(level => {
    const mesh = buildMesh(dna,level);
    if (level !== 'near' || isCreature(dna) || dna.appearance?.revision !== 3) return mesh;
    // The main thread receives the shifts in place of the construction layout.
    const expressions = Object.fromEntries(NPC_MOODS.filter(mood => mood !== 'calm').map(mood => [mood,moodShift(dna,mesh,mood)]));
    expressions.blink = closureShift(dna,mesh);
    const charts = mesh.charts.map(({ portrait, ...chart }) => chart);
    return { ...mesh, expressions, charts };
  });
  return { meshes, motion: motion ? bakeMotion(dna) : null };
}
