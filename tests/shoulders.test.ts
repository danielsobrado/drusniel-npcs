import { expect, test } from 'vitest';
import { normalizeNpcRecipe, resolveNpc } from '../src/library/index';
import { NPC_PRESETS, presetRecipe } from '../src/library/presets';
import { Figure } from '../src/library/body/Figure';
import type { Vec3 } from '../src/library/vec';
import { buildOuter } from '../src/library/clothes/outer';
import { buildTop } from '../src/library/clothes/tops';
import { buildPortrait } from '../src/library/body/portrait';
import { buildHead } from '../src/library/body/buildHead';
import { buildLowerBody } from '../src/library/body/lowerBody';
import { buildHeadwear } from '../src/library/clothes/headwear';
import { sleeveNear } from '../src/library/clothes/armhole';
import { RACE_IDS } from '../src/library/catalog';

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

const hooded = (race: string, seed: string, level: 'middle' | 'far' = 'middle'): Figure => {
  const dna = resolveNpc(normalizeNpcRecipe({ ...presetRecipe('hunter', seed), race: race as never, revision: 3 }));
  return new Figure({ ...dna, wear: { ...dna.wear, head: 'hood', back: 'none', over: 'none' } }, level);
};
const SEEDS = ['a', 'b', 'c', 'd'];

test('the neck of a hood begins under it, whatever the size of head and shoulders', () => {
  for (const race of RACE_IDS) for (const seed of SEEDS) for (const level of ['middle', 'far'] as const) {
    const figure = hooded(race, seed, level);
    buildHead(figure);
    buildHeadwear(figure);
    const { head, draft } = figure;
    // It is drawn last, and its upper edge at the end.
    const edge = draft.position.slice(-3 * (figure.count(48, 12) + 1));
    for (let i = 0; i < edge.length; i += 3) {
      const p = edge.slice(i, i + 3) as unknown as Vec3;
      const local = head.local(p);
      // The cloth of the hood stands 0.07 heads off the skin.
      expect(head.distance(p) / figure.frame.headHeight, `${race} ${seed} ${level}`).toBeLessThan(0.065);
      if (local[2] > 0.1) expect(local[1], `${race} ${seed} ${level}: face`).toBeLessThan(head.marks.mouthY - 0.02);
    }
  }
}, 60_000);

test('no sleeve comes through what lies over the shoulders', () => {
  for (const race of RACE_IDS) for (const seed of SEEDS) {
    const figure = hooded(race, seed);
    const { cover } = buildTop(figure);
    const start = figure.draft.position.length;
    buildOuter(figure, cover);
    const k = figure.frame.wide;
    const sleeve = sleeveNear(figure, 0.016 * k);
    const row = (figure.count(50, 14) + 1) * 3;
    // Its two edges turn in under it. A fold may come a few millimetres close: the cloth has its own slack.
    for (let i = figure.draft.position.length - row * figure.count(18, 6); i < figure.draft.position.length - row; i += 3) {
      expect(i).toBeGreaterThan(start);
      expect(sleeve(figure.draft.position.slice(i, i + 3) as unknown as Vec3).d / k, `${race} ${seed}`).toBeGreaterThan(-0.01);
    }
  }
}, 60_000);

test('the spread neck of a serpent is folded away under a hood', () => {
  const top = (head: 'hood' | 'none'): number => {
    const figure = hooded('serpent', 'a');
    const worn = new Figure({ ...figure.dna, wear: { ...figure.dna.wear, head } }, 'middle');
    buildLowerBody(worn);
    return Math.max(...worn.draft.position.filter((_, i) => i % 3 === 1)) - worn.frame.neckY;
  };
  expect(top('none')).toBeGreaterThan(0);
  expect(top('hood')).toBeLessThan(0);
});

test('ears do not come through cloth that covers the whole head', () => {
  const ears = (head: string, race?: string): number => {
    const worn = race ? hooded(race, 'a') : figureOf('matron', 'd4', head);
    const figure = new Figure({ ...worn.dna, wear: { ...worn.dna.wear, head: head as never } }, 'middle');
    buildPortrait(figure, () => 0, (name) => (name.includes('left') ? 1 : -1));
    return figure.earBounds.length;
  };
  expect(ears('none')).toBeGreaterThan(0);
  expect(ears('coif')).toBe(0);
  expect(ears('none', 'goblin')).toBeGreaterThan(0);
  expect(ears('hood', 'goblin')).toBe(0);
});
