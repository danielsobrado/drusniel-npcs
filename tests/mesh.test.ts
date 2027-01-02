import { describe, expect, it } from 'vitest';
import { CULTURE_IDS, RACES, RACE_IDS } from '../src/library/catalog';
import { checkMesh } from './checkMesh';
import { buildNpcMesh, type NpcMesh } from '../src/library/NpcMesh';
import { normalizeNpcRecipe } from '../src/library/NpcRecipe';
import { resolveNpc } from '../src/library/resolveNpc';
import { rigOf } from '../src/library/rig/rigOf';
import { LEVEL_BONES, NPC_BONES, NPC_PARENTS, type NpcLevel } from '../src/library/rig/bones';

const LEVELS: readonly NpcLevel[] = ['near', 'middle', 'far'];
/** Volume a closed surface holds: positive only where it is wound outward. */
function volume({ position, index }: NpcMesh): number {
  let sum = 0;
  const p = (i: number): [number, number, number] => [position[i * 3]!, position[i * 3 + 1]!, position[i * 3 + 2]!];
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [p(index[i]!), p(index[i + 1]!), p(index[i + 2]!)];
    sum += (a[0] * (b[1] * c[2] - b[2] * c[1]) + a[1] * (b[2] * c[0] - b[0] * c[2]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6;
  }
  return sum;
}

describe('skeleton', () => {
  it('keeps 55, 25 and 21 bones, parents first', () => {
    expect(LEVELS.map((level) => LEVEL_BONES[level].length)).toEqual([55, 25, 21]);
    expect(new Set(NPC_BONES).size).toBe(55);
    NPC_PARENTS.forEach((parent, bone) => expect(parent).toBeLessThan(bone));
  });
});

describe('mesh', () => {
  it.each(RACE_IDS)('is whole for a %s at every level', (race) => {
    for (const sexPresentation of [0, 1]) for (const level of LEVELS) {
      const mesh = buildNpcMesh(resolveNpc(normalizeNpcRecipe({ npcId: `mesh-${race}`, race, sexPresentation })), level);
      checkMesh(mesh, `${race} ${level}`, rigOf(RACES[race].form));
      expect(volume(mesh)).toBeGreaterThan(0.01);
      expect(mesh.bounds.min[1]).toBeGreaterThan(-0.03);
    }
  });

  it('is the same every time', () => {
    const recipe = normalizeNpcRecipe({ npcId: 'twice', race: 'elf', context: { culture: CULTURE_IDS[0] } });
    expect(buildNpcMesh(resolveNpc(recipe))).toEqual(buildNpcMesh(resolveNpc(recipe)));
  });
});
