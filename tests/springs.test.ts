import { expect, it } from 'vitest';
import { moverOf, normalizeCreatureRecipe, normalizeNpcRecipe, resolveCreature, resolveNpc, skeletonOf, type BeingDna } from '../src/library/index';
import { placeBones } from '../src/library/motion/skin';
import { springsOf } from '../src/library/springsOf';
import type { Vec3 } from '../src/library/vec';

/** Runs off, stops dead, and gives the turns of the last bone that swings after every step. */
function swing(dna: BeingDna, bone: string, fps: number): { readonly moved: number; readonly settled: number } {
  const { rig, joints } = skeletonOf(dna);
  const [chain] = springsOf(dna);
  const pose = moverOf(dna).at({ clip: 'idle', time: 0, phase: 0 });
  const placed = placeBones(joints, pose, rig);
  const index = rig.index(bone) * 4;
  const from = [...pose.turns.subarray(index, index + 4)];
  const off = (turns: Float32Array): number => 2 * Math.acos(Math.min(1, Math.abs(from.reduce((sum, value, k) => sum + value * turns[index + k]!, 0))));
  let [z, moved, last] = [0, 0, 0];
  for (let frame = 0; frame < fps * 5; frame += 1) {
    const at: Vec3 = [0, 0, (z += frame < fps ? 3 / fps : 0)];
    const turns = pose.turns.slice();
    chain!.swing(turns, placed, { at, turn: [0, 0, 0, 1] }, 1 / fps);
    expect(turns.every(Number.isFinite)).toBe(true);
    last = off(turns);
    moved = Math.max(moved, last);
  }
  return { moved, settled: last };
}

const cloaked = resolveNpc(normalizeNpcRecipe({ npcId: 'cloak', overrides: { wear: { back: 'cape' } } }));
const wolf = resolveCreature(normalizeCreatureRecipe({ creatureId: 'tail', kind: 'wolf' }));

it.each([['cloak', cloaked, 'Cape2'], ['tail', wolf, 'Tail2']] as const)('a %s swings when its owner runs off, and comes to rest', (_, dna, bone) => {
  for (const fps of [30, 144]) {
    const { moved, settled } = swing(dna, bone, fps);
    expect(moved, `${fps} frames`).toBeGreaterThan(0.03);
    expect(settled, `${fps} frames`).toBeLessThan(0.02);
  }
});

it('nothing swings on somebody without a cloak', () => {
  expect(springsOf(resolveNpc(normalizeNpcRecipe({ npcId: 'plain', overrides: { wear: { back: 'none' } } })))).toHaveLength(0);
});
