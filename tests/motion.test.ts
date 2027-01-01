import { describe, expect, it } from 'vitest';
import { RACES, RACE_IDS } from '../src/library/catalog';
import { NPC_CLIPS } from '../src/library/motion/clips';
import { WALK } from '../src/library/motion/gait';
import { NpcMotion } from '../src/library/motion/NpcMotion';
import { placeBones } from '../src/library/motion/skin';
import { normalizeNpcRecipe } from '../src/library/NpcRecipe';
import { resolveNpc } from '../src/library/resolveNpc';
import { boneIndex } from '../src/library/rig/bones';
import { buildFrame } from '../src/library/rig/Frame';
import { rotate, type Vec3 } from '../src/library/vec';

const person = (race: (typeof RACE_IDS)[number]) => resolveNpc(normalizeNpcRecipe({ npcId: `motion-${race}`, race }));

describe('motion', () => {
  it.each(RACE_IDS)('gives a %s whole turns in every clip', (race) => {
    const motion = new NpcMotion(person(race));
    for (const clip of NPC_CLIPS) for (let i = 0; i < 24; i += 1) {
      const { turns, hip } = motion.at({ clip, time: i * 0.37, phase: i / 24 });
      expect(hip.every(Number.isFinite)).toBe(true);
      for (let k = 0; k < turns.length; k += 4) expect(Math.hypot(turns[k]!, turns[k + 1]!, turns[k + 2]!, turns[k + 3]!)).toBeCloseTo(1, 4);
    }
  });

  it.each(RACE_IDS.filter((race) => RACES[race].form !== 'coil'))('keeps the ball of a standing %s foot where it is while it walks', (race) => {
    const dna = person(race);
    const frame = buildFrame(dna.body);
    const motion = new NpcMotion(dna);
    const rate = motion.stepRate('walk', motion.pace);
    const toe = boneIndex('LeftToeBase');
    const spots: number[] = [];
    let low = Infinity;
    for (let phase = 0.1; phase < WALK.stance - 0.06; phase += 0.02) {
      const { at } = placeBones(frame.joints, motion.at({ clip: 'walk', time: 0, phase }))[toe]!;
      spots.push(at[2] + (phase / rate) * motion.pace);
      low = Math.min(low, at[1]);
    }
    expect(Math.max(...spots) - Math.min(...spots)).toBeLessThan(0.035 * frame.height);
    expect(low).toBeGreaterThan(-0.02);
  });

  it('steps with the tips of eight legs level and unturned, and never lifts them all', () => {
    const dna = person('rakhnid');
    const { joints, ankle } = buildFrame(dna.body);
    const motion = new NpcMotion(dna);
    for (let phase = 0; phase < 1; phase += 0.05) {
      const placed = placeBones(joints, motion.at({ clip: 'walk', time: 0, phase }));
      const feet = ['LeftFoot', 'RightFoot'].map((name) => placed[boneIndex(name)]!);
      expect(Math.min(...feet.map(({ at }) => at[1])) - ankle).toBeCloseTo(0, 2);
      for (const { turn } of feet) expect(Math.abs(turn[3])).toBeCloseTo(1, 5);
    }
  });

  it('keeps the tail of a serpent on the ground however low it lies', () => {
    const dna = person('serpent');
    const { joints, height } = buildFrame(dna.body);
    const motion = new NpcMotion(dna);
    for (const clip of NPC_CLIPS) for (const phase of [0, 0.3, 0.6, 1]) {
      const placed = placeBones(joints, motion.at({ clip, time: 0, phase }));
      for (const name of ['LeftLeg', 'LeftFoot', 'LeftToeBase']) expect(Math.abs(placed[boneIndex(name)]!.at[1] - joints[boneIndex(name)]![1]), `${clip} ${name}`).toBeLessThan(0.03 * height);
    }
  });

  it('holds a carried staff upright and on the ground', () => {
    const dna = resolveNpc(normalizeNpcRecipe({ npcId: 'staff', overrides: { wear: { right: 'staff' } } }));
    const frame = buildFrame(dna.body);
    const motion = new NpcMotion(dna);
    const hand = placeBones(frame.joints, motion.at({ clip: 'idle', time: 0 }))[boneIndex('RightHand')] as { at: Vec3 };
    expect(hand.at[1] / frame.height).toBeGreaterThan(0.55);
    expect(hand.at[1] / frame.height).toBeLessThan(0.68);
  });

  it('bends elbows forward and knees forward', () => {
    const dna = person('human');
    const frame = buildFrame(dna.body);
    const placed = placeBones(frame.joints, new NpcMotion(dna).at({ clip: 'idle', time: 0 }));
    const at = (name: string): Vec3 => placed[boneIndex(name)]!.at;
    expect(at('LeftHand')[2]).toBeGreaterThan(at('LeftForeArm')[2]);
    expect(at('LeftLeg')[2]).toBeGreaterThan((at('LeftUpLeg')[2] + at('LeftFoot')[2]) / 2);
    // Palms look at the thighs.
    expect(rotate(placed[boneIndex('LeftHand')]!.turn, [-0.788, -0.616, 0])[0]).toBeLessThan(-0.6);
  });
});
