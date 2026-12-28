import { describe, expect, it } from 'vitest';
import { normalizeNpcRecipe, resolveNpc } from '../src/library/index';
import { buildNpcMesh } from '../src/library/NpcMesh';
import { toOklch } from '../src/library/color';

const drow = (i: number, revision: 1 | 2 = 2) => resolveNpc(normalizeNpcRecipe({ npcId: `drow-${i}`, race: 'darkElf', revision, sexPresentation: i % 2, context: { culture: 'umbrakor', profession: 'neighbour', wealth: 0.4, climate: 'mild' } }));

describe('dark elves', () => {
  it('have blue-grey skin, pale hair and eyes that are not bright', () => {
    for (let i = 0; i < 24; i += 1) {
      const { palette } = drow(i);
      const [skin, hair, iris] = [toOklch(palette.skin), toOklch(palette.hair), toOklch(palette.iris)];
      expect(skin.h).toBeGreaterThan(215);
      expect(skin.h).toBeLessThan(255);
      expect(skin.c).toBeLessThan(0.07);
      expect(hair.l).toBeGreaterThan(0.8);
      expect(iris.c).toBeLessThan(0.07);
    }
  });

  it('have short pointed ears that do not stand out', () => {
    for (let i = 0; i < 12; i += 1) {
      const { ears, earSpread } = drow(i).face;
      expect(ears).toBeGreaterThan(0.08);
      expect(ears).toBeLessThan(0.32);
      expect(earSpread).toBeLessThanOrEqual(0.35);
    }
  });
});

describe('the lower lip', () => {
  it('looks out of the face, so that no teeth show on a closed mouth', () => {
    for (const race of ['human', 'darkElf', 'orc', 'goblin'] as const) {
      const mesh = buildNpcMesh(resolveNpc(normalizeNpcRecipe({ npcId: 'lips', race, revision: 2 })), 'near');
      const lower = mesh.charts.filter(({ role }) => role === 'lip')[1]!;
      const p = mesh.position;
      let forward = 0;
      for (let i = 0; i < mesh.index.length; i += 3) {
        const [a, b, c] = [mesh.index[i]! * 3, mesh.index[i + 1]! * 3, mesh.index[i + 2]! * 3];
        if (a < lower.start * 3 || a >= (lower.start + lower.count) * 3) continue;
        forward += (p[b]! - p[a]!) * (p[c + 1]! - p[a + 1]!) - (p[b + 1]! - p[a + 1]!) * (p[c]! - p[a]!);
      }
      expect(forward, race).toBeGreaterThan(0);
    }
  });
});
