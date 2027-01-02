import { expect, test } from 'vitest';
import { normalizeNpcRecipe, resolveNpc } from '../src/library/index';
import { NPC_PRESETS, presetRecipe } from '../src/library/presets';
import { Figure } from '../src/library/body/Figure';
import type { Vec3 } from '../src/library/vec';
import { buildOuter } from '../src/library/clothes/outer';
import { buildTop } from '../src/library/clothes/tops';
import { buildPortrait } from '../src/library/body/portrait';

const figureOf = (id: string, seed: string, head?: string): Figure => {
  const dna = resolveNpc(normalizeNpcRecipe({ ...presetRecipe(id, seed), revision: 3 }));
  return new Figure(head ? { ...dna, wear: { ...dna.wear, head } } as typeof dna : dna, 'middle');
};

test('what lies over the shoulders stays on them, whoever wears it', () => {
  let worn = 0;
  for (const { id } of NPC_PRESETS) for (const seed of ['a', 'b']) {
    const figure = figureOf(id, seed);
    const { wear } = figure.dna;
    if (wear.back !== 'cape' && wear.over !== 'shawl' && wear.over !== 'mantle') continue;
    worn += 1;
    const { cover } = buildTop(figure);
    const start = figure.draft.position.length;
    buildOuter(figure, cover);
    const k = figure.frame.wide;
    const nape = cover.at(cover.collar(Math.PI), Math.PI);
    for (let i = start; i < figure.draft.position.length; i += 3) {
      const p = figure.draft.position.slice(i, i + 3) as unknown as Vec3;
      expect(p[1] - nape[1], `${id} ${seed}`).toBeLessThan(0.2 * k);
      expect(Math.hypot(p[0], p[2]), `${id} ${seed}`).toBeLessThan(0.85 * k);
    }
  }
  expect(worn).toBeGreaterThan(20);
}, 60_000);

test('ears do not come through cloth that covers the whole head', () => {
  const ears = (head: string): number => {
    const figure = figureOf('matron', 'd4', head);
    buildPortrait(figure, () => 0, (name) => (name.includes('left') ? 1 : -1));
    return figure.earBounds.length;
  };
  expect(ears('none')).toBeGreaterThan(0);
  expect(ears('coif')).toBe(0);
});
