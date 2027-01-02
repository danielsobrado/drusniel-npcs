import { buildMesh, checkSkinClipping, normalizeNpcRecipe, NpcMotion, resolveNpc, skeletonOf } from '../package-dist/index.js';

// Stress-pose clipping sweep across representative trades and races.
const FIXTURES = [
  { id: 'human-guard', race: 'human', profession: 'guard' },
  { id: 'human-smith', race: 'human', profession: 'smith' },
  { id: 'elf-cleric', race: 'elf', profession: 'lumina-cleric' },
  { id: 'dwarf-warden', race: 'dwarf', profession: 'depth-warden' },
  { id: 'orc-ironsmith', race: 'orc', profession: 'salvage-ironsmith' }
];

const CLIPS = ['idle', 'walk', 'run'];
const MAX_ALLOWED = 0.045;
let worst = 0;
let worstLabel = '';

for (const { id, race, profession } of FIXTURES) {
  const dna = resolveNpc(normalizeNpcRecipe({ npcId: id, race, revision: 4, context: { profession } }));
  const mesh = buildMesh(dna, 'middle');
  const { joints, rig } = skeletonOf(dna);
  const motion = new NpcMotion(dna);
  for (const clip of CLIPS) {
    for (const phase of [0, 0.25, 0.5, 0.75]) {
      const report = checkSkinClipping(mesh, joints, motion.at({ clip, time: phase, phase }), rig);
      if (report.maxDepth > worst) {
        worst = report.maxDepth;
        worstLabel = `${id}:${clip}@${phase}`;
      }
    }
  }
}

console.log(`Clipping sweep OK: worst=${(worst * 1000).toFixed(2)}mm (${worstLabel || 'none'})`);
if (worst > MAX_ALLOWED) {
  console.error(`Clipping exceeded ${(MAX_ALLOWED * 1000).toFixed(1)}mm budget.`);
  process.exit(1);
}
