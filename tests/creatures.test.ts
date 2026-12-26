import { describe, expect, it } from 'vitest';
import { CREATURE_KINDS, buildMesh, checkRig, moverOf, normalizeCreatureRecipe, parseBeing, parseCreatureRecipe, resolveCreature, serializeCreatureRecipe, skeletonOf, strainOf, type CreatureKind } from '../src/library/index';
import { placeBones } from '../src/library/motion/skin';

const creature = (kind: CreatureKind, creatureId = 'one') => resolveCreature(normalizeCreatureRecipe({ creatureId, kind }));
const BUDGET = { near: 60000, middle: 18000, far: 6500 } as const;

describe.each(CREATURE_KINDS)('%s', (kind) => {
  it('is built soundly at every level', () => {
    const dna = creature(kind);
    const { joints, rig } = skeletonOf(dna);
    for (const level of ['near', 'middle', 'far'] as const) {
      const mesh = buildMesh(dna, level);
      expect(checkRig(mesh, joints, rig), level).toEqual([]);
      expect(mesh.index.length / 3, level).toBeLessThan(BUDGET[level]);
      expect(mesh.bounds.min[1], level).toBeGreaterThan(-0.05 * dna.body.height);
    }
    expect(rig.levels.middle.length).toBeLessThanOrEqual(31);
  });

  it('keeps standing feet where they are, and its paws on the ground', () => {
    const dna = creature(kind);
    const { joints, rig } = skeletonOf(dna);
    const mover = moverOf(dna);
    const paw = rig.index('LeftHindPaw');
    const at = (clip: string, phase: number) => placeBones(joints, mover.at({ clip, time: 0, phase }), rig)[paw]!.at;
    const step = 0.02;
    const slide = (at('walk', 0.3)[2] - at('walk', 0.3 + step)[2]) / (step / mover.stepRate('walk', mover.pace));
    expect(slide / mover.pace).toBeGreaterThan(0.9);
    expect(slide / mover.pace).toBeLessThan(1.1);
    for (const clip of ['idle', 'eat', 'walk']) expect(Math.abs(at(clip, 0.2)[1] - joints[paw]![1]), clip).toBeLessThan(dna.body.height * 0.04);
  });

  it('bends without tearing', () => {
    const dna = creature(kind);
    const { joints, rig } = skeletonOf(dna);
    const mesh = buildMesh(dna, 'middle');
    const mover = moverOf(dna);
    for (const clip of mover.clips) for (const phase of [0.2, 0.45, 0.8]) {
      const { stretched, worst } = strainOf(mesh, joints, rig, mover.at({ clip, time: 0, phase }));
      expect(stretched, `${clip} ${phase} ${worst}`).toBeLessThan(0.05);
    }
  });
});

it('reads a creature back as it was written, and tells it from a person', () => {
  const recipe = normalizeCreatureRecipe({ creatureId: 'Fang', kind: 'warg', overrides: { body: { height: 9 }, form: { horn: 'spike' } } });
  expect(recipe.overrides.body?.height).toBe(4);
  expect(parseCreatureRecipe(serializeCreatureRecipe(recipe))).toEqual(recipe);
  expect(parseBeing(serializeCreatureRecipe(recipe))).toEqual(recipe);
  expect(() => normalizeCreatureRecipe({ creatureId: 'x', kind: 'dodo' as never })).toThrow(/dodo/u);
  expect(() => normalizeCreatureRecipe({ creatureId: 'x', kind: 'dog', overrides: { body: { heigth: 1 } as never } })).toThrow(/heigth/u);
});
