import { RACES, RACE_IDS, resolveBeing, buildMesh, NpcMotion } from '../package-dist/index.js';
import { NPC_PRESETS, presetRecipe } from '../package-dist/presets.js';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

export function fixtures(all) {
  const samples = RACE_IDS.flatMap((race) => {
    const [adult, old] = RACES[race].years;
    const changes = [
      {},
      { hair: { style: 'bald' } },
      { hair: { style: 'swept', beard: 'short' } },
      { wear: { head: 'hood' } },
      { wear: { head: 'helmet' }, hair: { style: 'braid' } },
      { marks: { eye: 'patchLeft' } },
      { marks: { ear: 'tornRight', ...(RACES[race].face.tusks >= 0.08 ? { tusk: 'brokenLeft' } : {}) } },
      { marks: { eye: 'blindRight' }, hair: { beard: 'long' } }
    ];
    return changes.map((overrides, i) => ({
      npcId: 'realism-' + race + '-' + i,
      race,
      sexPresentation: i % 2,
      ageYears: Math.round(adult + (old - adult) * [0.1, 0.45, 0.75, 0.95][i >> 1]),
      overrides
    }));
  });
  const controls = ['orc', 'goblin', 'human', 'darkElf'];
  if (!all) return samples.filter((r) => r.npcId === 'realism-' + r.race + '-' + [0, 6, 4, 7][controls.indexOf(r.race)]);
  return [
    ...samples,
    ...controls.map((race) => ({ race, npcId: 'uv-audit-1' })),
    ...NPC_PRESETS.map(({ id }) => presetRecipe(id, 'audit-' + id))
  ];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const recipe of fixtures(process.argv.includes('--all'))) {
    for (const revision of [1, 2, 3]) {
      const dna = resolveBeing({ ...recipe, revision });
      const motion = new NpcMotion(dna);
      const hash = createHash('sha256').update(JSON.stringify(dna));
      for (const clip of motion.clips)
        for (let i = 0; i < 32; i++) {
          const pose = motion.at({ clip, phase: i / 32, time: (i * motion.seconds(clip)) / 32 });
          hash.update(pose.hip).update(pose.turns);
        }
      for (const level of ['near', 'middle', 'far']) {
        for (const a of Object.values(buildMesh(dna, level))) if (ArrayBuffer.isView(a)) hash.update(a);
      }
      console.log(JSON.stringify({ recipe, revision, hash: hash.digest('hex') }));
    }
  }
}
