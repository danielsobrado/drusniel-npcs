import { expect, it } from 'vitest';
import { buildMesh, checkRig, resolveBeing, shapeKey, skeletonOf, type NpcLevel, type NpcMesh } from '../src/library/index';
import { packAtlas } from '../src/library/three/atlas';
import { BEASTS, FOLK, HARD, QUALITY_TESTS, TRADES, rankOf, type Fixture } from './fixtures';

const LEVELS: readonly NpcLevel[] = ['near', 'middle', 'far'];

/** Builds a fixture at a level, and says what is wrong with it. */
function sound({ id, recipe }: Fixture, level: NpcLevel): NpcMesh {
  const dna = resolveBeing(recipe);
  const { joints, rig } = skeletonOf(dna);
  const mesh = buildMesh(dna, level);
  expect(checkRig(mesh, joints, rig), `${id} ${level}`).toEqual([]);
  expect(packAtlas(mesh.charts, 2048).scale, `${id} ${level} charts`).toBeGreaterThan(0);
  return mesh;
}

it.each([['trade', TRADES], ['creature', BEASTS]] as const)('every %s of the audit is sound and within its budget at every level', (group, fixtures) => {
  for (const level of LEVELS) {
    const counts = fixtures.map((fixture) => sound(fixture, level).index.length / 3);
    const { most, p95 } = QUALITY_TESTS.budgets[group][level];
    expect(Math.max(...counts), `${level} most`).toBeLessThanOrEqual(most);
    expect(rankOf(counts, 0.95), `${level} p95`).toBeLessThanOrEqual(p95);
  }
});

it('every race, age and sex, and every awkward pair of pieces, is sound', () => {
  expect(FOLK).toHaveLength(36);
  for (const fixture of [...FOLK, ...HARD]) for (const level of LEVELS) sound(fixture, level);
});

it('the same recipe gives the same body to the last number', () => {
  for (const { id, recipe } of [TRADES[0]!, TRADES.at(-1)!, BEASTS[0]!, HARD[0]!]) for (const level of LEVELS) {
    const [a, b] = [0, 1].map(() => buildMesh(resolveBeing(recipe), level)) as [NpcMesh, NpcMesh];
    expect(a, `${id} ${level}`).toEqual(b);
  }
});

/** What `shapeKey` leaves out may not change a single vertex: bodies are shared by it. */
it('colours, wear, skin and hides do not change the shape', () => {
  for (const { id, recipe } of [...TRADES.slice(0, 12), ...HARD, ...BEASTS]) {
    const dna = resolveBeing(recipe);
    const palette = Object.fromEntries(Object.keys(dna.palette).map((key) => [key, '#123456']));
    const other = ('hide' in dna ? { ...dna, palette, hide: change(dna.hide) } : { ...dna, palette, skin: change(dna.skin), cloth: change(dna.cloth) }) as unknown as typeof dna;
    expect(shapeKey(other)).toBe(shapeKey(dna));
    expect(buildMesh(other, 'middle'), id).toEqual(buildMesh(dna, 'middle'));
  }
});

const change = <T extends object>(section: T): T => Object.fromEntries(Object.entries(section).map(([key, value]) => [key, typeof value === 'number' ? 1 - value * 0.5 : value])) as T;
