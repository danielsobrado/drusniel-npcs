import { describe, expect, it } from 'vitest';
import { RACES, normalizeNpcRecipe, resolveNpc } from '../src/library/index';
import { presetRecipe } from '../src/library/presets';
import { startProject, withTrade } from '../src/app/Project';
import { DOMAINS, changedGroups, type LockId } from '../src/app/traits';
import { difference, variationsOf } from '../src/app/variations';

const smith = normalizeNpcRecipe({ ...presetRecipe('smith', 'anna'), overrides: { face: { nose: 0.9 }, wear: { head: 'none' }, manner: { energy: 1.3 } } });
const locks = (...domains: string[]) => {
  const ids = new Set<LockId>(DOMAINS.filter(({ id }) => domains.includes(id)).flatMap(({ locks }) => locks));
  return (id: LockId): boolean => ids.has(id);
};

describe('variations', () => {
  it('are the same six every time, and others in the next round', () => {
    const six = variationsOf(smith, locks('race', 'age'), 'balanced');
    expect(six).toHaveLength(6);
    expect(variationsOf(smith, locks('race', 'age'), 'balanced')).toEqual(six);
    expect(variationsOf(smith, locks('race', 'age'), 'balanced', 1)).not.toEqual(six);
  });

  it('leave alone what is locked', () => {
    const own = resolveNpc(smith);
    for (const { id, locks: groups } of DOMAINS.slice(2)) {
      for (const next of variationsOf(smith, locks('race', 'age', id), 'wild')) {
        const changed = changedGroups(own, resolveNpc(next));
        expect(changed.size).toBeGreaterThan(0);
        for (const group of groups) expect(changed.has(group as never), `${id}: ${group}`).toBe(false);
        expect([next.race, next.ageYears, next.npcId]).toEqual([smith.race, smith.ageYears, smith.npcId]);
        expect(next.overrides.manner?.energy).toBe(1.3);
      }
    }
  });

  it('differ from the person and from one another, more so the wilder they are', () => {
    const gap = (strength: 'subtle' | 'balanced' | 'wild'): number => {
      const people = [smith, ...variationsOf(smith, locks('race', 'age'), strength)].map(resolveNpc);
      const gaps = people.flatMap((a, i) => people.slice(i + 1).map((b) => difference(a, b)));
      expect(Math.min(...gaps)).toBeGreaterThan(0.5);
      return gaps.reduce((sum, value) => sum + value, 0) / gaps.length;
    };
    const [subtle, balanced, wild] = [gap('subtle'), gap('balanced'), gap('wild')];
    expect(balanced).toBeGreaterThan(subtle * 1.3);
    expect(wild).toBeGreaterThan(balanced * 1.2);
  });

  it('take a large nose along to another race, but no pointed ears to one without', () => {
    const elf = normalizeNpcRecipe({ npcId: 'lia', race: 'elf', overrides: { face: { nose: 1 } } });
    const others = Array.from({ length: 6 }, (_, round) => variationsOf(elf, locks('age', 'face', 'body', 'clothes', 'colours'), 'wild', round)).flat();
    const round = others.filter(({ race }) => RACES[race].face.ears === 0).map(resolveNpc);
    expect(round.length).toBeGreaterThan(0);
    for (const { face } of round) expect(face.ears).toBe(0);
    expect(Math.max(...round.map(({ face }) => face.nose))).toBeGreaterThan(0.7);
  });

  it('are none when everything is locked', () => {
    expect(variationsOf(smith, () => true, 'wild')).toEqual([]);
  });
});

it('another trade dresses the same person', () => {
  const project = { ...startProject(), recipe: smith };
  const guard = withTrade(project, 'guard');
  const changed = changedGroups(resolveNpc(smith), resolveNpc(guard.recipe));
  expect(guard.recipe.context.profession).toBe('guard');
  expect(changed.has('wear')).toBe(true);
  for (const group of ['features', 'hair', 'skin', 'person-colours', 'build', 'proportions'] as const) expect(changed.has(group), group).toBe(false);
});
