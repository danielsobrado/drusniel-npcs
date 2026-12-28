import { expect, it } from 'vitest';
import { buildNpcMesh, normalizeNpcRecipe, resolveNpc } from '../src/library';
import { resolveHeadLandmarks } from '../src/library/body/landmarks';
import type { Vec3 } from '../src/library/vec';

/** Hair is drawn where it grows: under a sharp nose or behind an opening jaw it would show as black holes. */
it.each([
  ['goblin', 'snik', 3], ['goblin', 'nix', 3], ['orc', 'ugg', 3],
  ['human', 'tomas', 1], ['human', 'tomas', 2], ['dwarf', 'borin', 2], ['elf', 'liriel', 2], ['darkElf', 'zil', 2], ['human', 'ilse', 3]
] as const)('leaves the face of a %s (%s, revision %i) free of the hair cap', (race, npcId, revision) => {
  const dna = resolveNpc(normalizeNpcRecipe({ npcId, race, revision, overrides: { hair: { style: 'wild', beard: 'none' } } }));
  const { head } = resolveHeadLandmarks(dna);
  for (const level of ['near', 'middle', 'far'] as const) {
    const mesh = buildNpcMesh(dna, level);
    const hair = mesh.charts.filter((chart) => chart.role === 'hair');
    expect(hair.length).toBeGreaterThan(0);
    const inFace = [...mesh.index].filter((id) => {
      if (!hair.some(({ start, count }) => id >= start && id < start + count)) return false;
      const [x, y, z] = head.local([mesh.position[id * 3]!, mesh.position[id * 3 + 1]!, mesh.position[id * 3 + 2]!] as Vec3);
      return Math.abs(x) < 0.12 && z > 0.2 && y > -0.5 && y < 0.03;
    });
    expect(inFace, level).toEqual([]);
  }
});
