import { expect, it } from 'vitest';
import { bakeMotion, NpcMotion, resolveNpc, normalizeNpcRecipe, NPC_CLIPS, HUMANOID } from '../src/library';
import { bakedRows, bakedTexels } from '../src/library/motion/bakeMotion';
import { CrowdPerson } from '../src/library/three/CrowdPerson';
import { limit, reachFor } from '../src/library/motion/jointLimits';
import { motionPreview } from '../src/engine/materialPreview';

it('keeps sprint private and preserves the clock through the switch', () => {
  const dna = resolveNpc(normalizeNpcRecipe({ npcId: 'realism-goblin-6', race: 'goblin', revision: 4 }));
  const motion = new NpcMotion(dna),
    g = motion.locomotion!;
  expect(motion.clips).toEqual(NPC_CLIPS);
  expect(bakeMotion(dna).length).toBe(bakedRows(motion) * bakedTexels(HUMANOID) * 4);
  expect(bakedRows(motion)).toBe(32 * (motion.clips.length + 1));
  expect(() => motion.stepRate('walk', NaN)).toThrow();
  expect(() => motion.stepRate('run', -1)).toThrow();
  for (const name of ['slow', 'walk', 'run', 'sprint'] as const) {
    const speed = g.speeds[name],
      clip = name === 'slow' ? 'walk' : name === 'sprint' ? 'run' : name;
    const cycle = g.sample(clip, speed);
    expect(motion.stepRate(clip, speed) * cycle.stride).toBeCloseTo(speed, 8);
    for (const phase of [0, 0.25, 0.5, 0.64, 0.96, 1]) {
      const state = { clip, phase, speed, time: phase / cycle.rate, periodic: true };
      expect(motion.at(state).turns.every(Number.isFinite)).toBe(true);
    }
  }
  const actor = new CrowdPerson(0, 0, motion, 0);
  actor.play('run');
  actor.speed = g.speeds.sprint;
  actor.advance(0.31);
  actor.advance(0.17);
  const out = new Float32Array(3);
  actor.frames(out, 0, 0);
  expect(out[0]).toBeGreaterThanOrEqual(NPC_CLIPS.length * 32);
  expect(out[1]).toBeLessThan(bakedRows(motion));
  expect(motionPreview('?gait=sprint&rate=0.5').rate).toBe(0.5);
});

it('limits the analytic hinge and wrist envelope', () => {
  expect(limit('wrist', 5)).toBeCloseTo((65 * Math.PI) / 180);
  expect(limit('deviation', -5)).toBeCloseTo((-28 * Math.PI) / 180);
  expect(reachFor('elbow', 0.5, 0.5, 2)).toBeLessThan(1);
  expect(reachFor('knee', 0.5, 0.5, 0)).toBeCloseTo(Math.cos((145 * Math.PI) / 360));
});

it('pins a foot in world space and rejects cliffs and invalid samples', async () => {
  const { FootContacts } = await import('../src/library/motion/contacts');
  const motion = new NpcMotion(resolveNpc(normalizeNpcRecipe({ npcId: 'slope', revision: 4 })));
  const contacts = new FootContacts();
  for (const height of [0, 0.06, 1, NaN]) {
    const pose = motion.at({
      time: 0.1,
      phase: 0.1,
      clip: 'walk',
      ground: {
        contacts,
        origin: [0, 0, 0],
        yaw: 0,
        sample: () => ({ height, normal: [0, 1, 0.2] })
      }
    });
    expect(pose.turns.every(Number.isFinite)).toBe(true);
    expect(contacts.unreachableGround).toBe(height === 1);
  }
});
