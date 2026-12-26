import { describe, expect, it } from 'vitest';
import { NPC_MOODS, RACE_IDS, buildNpcMesh, checkRig, moodShift, moverOf, normalizeNpcRecipe, resolveNpc, skeletonOf, strainOf, type NpcDna, type NpcDnaOverrides, type NpcMesh } from '../src/library/index';

const person = (npcId: string, overrides: NpcDnaOverrides = {}, race: (typeof RACE_IDS)[number] = 'human'): NpcDna => resolveNpc(normalizeNpcRecipe({ npcId, race, overrides }));
const same = (a: NpcMesh, b: NpcMesh): boolean => a.position.length === b.position.length && a.position.every((value, i) => value === b.position[i]);

describe.each(RACE_IDS)('a %s', (race) => {
  const dna = person(`face-${race}`, {}, race);
  const mesh = buildNpcMesh(dna, 'near');

  it('hangs well on its skeleton and bends without tearing', () => {
    const { rig, joints } = skeletonOf(dna);
    expect(checkRig(mesh, joints, rig)).toEqual([]);
    const middle = buildNpcMesh(dna, 'middle');
    const mover = moverOf(dna);
    for (const clip of mover.clips) for (const phase of [0.1, 0.6]) {
      const { stretched, worst } = strainOf(middle, joints, rig, mover.at({ clip, time: 0, phase }));
      expect(stretched, `${clip} ${phase} ${worst}`).toBeLessThan(0.06);
    }
  });

  it('makes every face with its head alone', () => {
    for (const mood of NPC_MOODS) {
      const { vertices, position, normal } = moodShift(dna, mesh, mood);
      expect(position.length).toBe(vertices.length * 3);
      expect([...position, ...normal].every(Number.isFinite)).toBe(true);
      if (mood === 'calm') expect(vertices).toHaveLength(0);
      else expect(vertices.length, mood).toBeGreaterThan(40);
      const farthest = position.reduce((most, value) => Math.max(most, Math.abs(value)), 0);
      expect(farthest, mood).toBeLessThan(0.05 * dna.body.height);
      const lowest = vertices.reduce((low, v) => Math.min(low, mesh.position[v * 3 + 1]!), Infinity);
      expect(lowest, mood).toBeGreaterThan(dna.body.height * 0.6);
    }
  });
});

describe('one side only', () => {
  const plain = { uneven: 0, eye: 'both', ear: 'whole', tusk: 'whole', shoulder: 'none' } as const;

  it('changes the body, and left is not right', () => {
    const bodyOf = (marks: NpcDnaOverrides['marks'], race: 'orc' = 'orc'): NpcMesh => buildNpcMesh(person('marks', { marks: { ...plain, ...marks }, hair: { style: 'bald' }, wear: { head: 'none' } }, race), 'near');
    const whole = bodyOf({});
    for (const [left, right] of [[{ ear: 'tornLeft' }, { ear: 'tornRight' }], [{ tusk: 'brokenLeft' }, { tusk: 'brokenRight' }], [{ eye: 'patchLeft' }, { eye: 'patchRight' }], [{ shoulder: 'left' }, { shoulder: 'right' }]] as const) {
      const [a, b] = [bodyOf(left), bodyOf(right)];
      expect(same(a, whole), JSON.stringify(left)).toBe(false);
      expect(same(a, b), JSON.stringify(left)).toBe(false);
    }
    expect(same(bodyOf({ uneven: 1 }), whole)).toBe(false);
  });

  it('leaves most people whole', () => {
    const people = Array.from({ length: 200 }, (_, i) => person(`crowd-${i}`).marks);
    const marked = people.filter(({ eye, ear }) => eye !== 'both' || ear !== 'whole').length;
    expect(marked).toBeLessThan(50);
  });
});
