import { usesAnatomy } from './NpcRecipe';
import { closureShift, moodShift, NPC_MOODS } from './body/faceField';
import { buildMesh, isCreature, parseBeing, resolveBeing } from './Being';
import type { NpcParts, NpcRequest } from './npcMessages';
import { bakeMotion } from './motion/bakeMotion';

/** What a request asks for, on whichever thread it is called. */
export function buildParts({ recipe, levels, motion, buildProfile, dialogue }: Omit<NpcRequest, 'id'>): NpcParts {
  const base = resolveBeing(parseBeing(recipe));
  const dna = dialogue && !isCreature(base) && base.appearance?.revision===4
    ? {...base,appearance:{...base.appearance,dialogue:true}} : base;
  const meshes = levels.map(level => {
    const mesh = buildMesh(dna,level);
    if (dialogue && mesh.index.length>72000*3) throw new Error('Dialogue geometry budget exceeded.');
    if (level !== 'near' || isCreature(dna) || !usesAnatomy(dna.appearance?.revision)) return mesh;
    // The main thread receives the shifts in place of the construction layout.
    const expressions = Object.fromEntries(NPC_MOODS.filter(mood => mood !== 'calm').map(mood => [mood,moodShift(dna,mesh,mood)]));
    expressions.blink = closureShift(dna,mesh);
    const charts = mesh.charts.map(({ portrait, ...chart }) => chart);
    return { ...mesh, expressions, charts };
  });
  return { ...(buildProfile?{buildProfile}:{}), meshes, motion: motion ? bakeMotion(dna) : null };
}
