import { expect, it, vi } from 'vitest';
import { Closeups } from '../src/engine/Closeups';
import { buildNpcMesh, normalizeNpcRecipe, moverOf, resolveNpc, type NpcClip, type NpcMesh } from '../src/library/index';
import { BAKED_FRAMES } from '../src/library/motion/bakeMotion';
import { CrowdPerson, NpcObject } from '../src/library/three/index';

const dna = resolveNpc(normalizeNpcRecipe({ npcId: 'close' }));
const mesh = buildNpcMesh(dna, 'far');
const person = (look = 0): CrowdPerson => new CrowdPerson(look, 0, moverOf(dna), 0.4);
const settled = (): Promise<void> => new Promise((resolve) => setTimeout(resolve));

function closeups(build: () => Promise<NpcMesh>) {
  const bodies: { gone: boolean; dispose(): void }[] = [];
  const close = new Closeups({ near: 5, far: 6, most: 2, retry: [1, 4], build, stage: () => {
    const body = { gone: false, dispose() { this.gone = true; } };
    bodies.push(body);
    return body;
  } });
  return { close, bodies };
}

it('the crowd draws somebody until their body is there, and again when they leave', async () => {
  let ready: (mesh: NpcMesh) => void = () => undefined;
  const { close, bodies } = closeups(() => new Promise((resolve) => (ready = resolve)));
  const one = person();
  close.update(0, [one], () => 3);
  await settled();
  expect([one.hidden, close.count]).toEqual([false, 0]);
  ready(mesh);
  await settled();
  expect([one.hidden, close.count]).toEqual([true, 1]);
  close.update(0, [one], () => 5.5);
  expect(one.hidden).toBe(true);
  close.update(0, [one], () => 7);
  expect([one.hidden, close.count, bodies[0]!.gone]).toEqual([false, 0, true]);
});

it('somebody who left before their body came stays in the crowd', async () => {
  let ready: (mesh: NpcMesh) => void = () => undefined;
  const { close, bodies } = closeups(() => new Promise((resolve) => (ready = resolve)));
  const one = person();
  close.update(0, [one], () => 3);
  close.update(0, [one], () => 9);
  ready(mesh);
  await settled();
  expect([one.hidden, bodies.length]).toEqual([false, 0]);
});

it('a body that fails is tried again, later every time, and does not take the place of others', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const build = vi.fn<() => Promise<NpcMesh>>().mockRejectedValueOnce(new Error('no')).mockRejectedValueOnce(new Error('no')).mockResolvedValue(mesh);
  const { close } = closeups(build);
  const one = person();
  const tick = async (seconds: number): Promise<number> => {
    close.update(seconds, [one], () => 3);
    await settled();
    return build.mock.calls.length;
  };
  expect([await tick(0), await tick(0.5), await tick(0.6), await tick(1.5), await tick(0.6)]).toEqual([1, 1, 2, 2, 3]);
  expect(one.hidden).toBe(true);
  expect(warn).toHaveBeenCalledTimes(2);
  warn.mockRestore();
});

it.each(['walk', 'talk', 'hammer'] as const)('goes on in the middle of a %s without a jump', (clip: NpcClip) => {
  const one = person();
  one.speed = clip === 'walk' ? 1.1 : undefined;
  one.play(clip);
  for (let i = 0; i < 40; i += 1) one.advance(1 / 30);
  const npc = new NpcObject(dna, mesh, { springs: false });
  const handOver = (): void => npc.resume({ clip, phase: one.moment.phase, speed: one.speed }, null);
  handOver();
  const turn = (name: string): number[] => npc.bones.find((bone) => bone.name === name)!.quaternion.toArray();
  const expected = moverOf(dna).at({ clip, time: 0, phase: one.phase, speed: one.speed });
  const hip = npc.bones.findIndex(({ name }) => name === 'LeftUpLeg');
  turn('LeftUpLeg').forEach((value, k) => expect(value).toBeCloseTo(expected.turns[hip * 4 + k]!, 3));
  // Both go by one clock from here on.
  for (let i = 0; i < 90; i += 1) {
    one.advance(1 / 30);
    npc.play({ clip, speed: one.speed, phase: one.phase });
    npc.update(1 / 30);
  }
  const later = moverOf(dna).at({ clip, time: 0, phase: one.phase, speed: one.speed }).turns;
  const oneFrameOn = moverOf(dna).at({ clip, time: 0, phase: one.phase + 1 / BAKED_FRAMES, speed: one.speed }).turns;
  const apart = (a: ArrayLike<number>, b: ArrayLike<number>): number => Math.max(...[0, 1, 2, 3].map((k) => Math.abs(a[k]! - b[k]!)));
  expect(apart(turn('LeftUpLeg'), later.subarray(hip * 4))).toBeLessThanOrEqual(apart(oneFrameOn.subarray(hip * 4), later.subarray(hip * 4)) + 1e-3);
  npc.dispose();
});

it('takes over a change between two clips half way', () => {
  const one = person();
  one.play('walk');
  one.advance(0.15);
  const { from, clip, phase, speed } = one.moment;
  expect(from).toMatchObject({ clip: 'idle', phase: 0.4 });
  expect(from!.share).toBeCloseTo(0.5);
  const npc = new NpcObject(dna, mesh, { springs: false });
  npc.resume({ clip: clip as NpcClip, phase, speed }, from as { clip: NpcClip; phase: number; share: number });
  const half = npc.bones.find(({ name }) => name === 'LeftUpLeg')!.quaternion.clone();
  npc.resume({ clip: clip as NpcClip, phase, speed });
  expect(half.angleTo(npc.bones.find(({ name }) => name === 'LeftUpLeg')!.quaternion)).toBeGreaterThan(0.01);
  npc.dispose();
});
