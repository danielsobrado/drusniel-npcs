import { expect, it } from 'vitest';
import { buildNpcMesh, normalizeNpcRecipe, resolveNpc } from '../src/library';
import { resolveHeadLandmarks } from '../src/library/body/landmarks';
import { portraitOf } from '../src/library/face/portrait';
import type { Vec3 } from '../src/library/vec';

/** Hair is drawn where it grows: under a sharp nose or behind an opening jaw it would show as black holes. */
it.each([['goblin', 'snik'], ['goblin', 'nix'], ['orc', 'ugg']] as const)('leaves the face of a %s (%s) free of the hair cap', (race, npcId) => {
  const dna = resolveNpc(normalizeNpcRecipe({ npcId, race, revision: 3, overrides: { hair: { style: 'wild', beard: 'none' } } }));
  const { head } = resolveHeadLandmarks(dna);
  const [brow, chin] = [portraitOf(dna).rest.form.anatomy.brow.y, -0.5];
  for (const level of ['near', 'middle', 'far'] as const) {
    const mesh = buildNpcMesh(dna, level);
    const hair = mesh.charts.filter((chart) => chart.role === 'hair');
    expect(hair.length).toBeGreaterThan(0);
    const inFace = [...mesh.index].filter((id) => {
      if (!hair.some(({ start, count }) => id >= start && id < start + count)) return false;
      const [x, y, z] = head.local([mesh.position[id * 3]!, mesh.position[id * 3 + 1]!, mesh.position[id * 3 + 2]!] as Vec3);
      return Math.abs(x) < 0.12 && z > 0.2 && y > chin && y < brow - 0.05;
    });
    expect(inFace, level).toEqual([]);
  }
});
