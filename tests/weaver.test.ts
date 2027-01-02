import { describe, expect, it } from 'vitest';
import { NPC_CLIPS, NpcMotion, buildMesh, normalizeNpcRecipe, resolveNpc, skeletonOf, strainOf, type NpcClip } from '../src/library';
import { placeBones } from '../src/library/motion/skin';
import { weaverLegs } from '../src/library/rig/weaver';
import { buildFrame } from '../src/library/rig/Frame';
import { add, length, rotate, sub, type Vec3 } from '../src/library/vec';

const folk = [1, 2, 3, 4].map((n) => resolveNpc(normalizeNpcRecipe({ npcId: `weaver-${n}`, race: 'rakhnid', revision: n as 1 | 2 | 3 | 4 })));

/** Where the tips of somebody's eight legs are, as their bones put them. */
function stand(dna: (typeof folk)[number]) {
  const { joints, rig } = skeletonOf(dna);
  const { height, hipY } = buildFrame(dna.body);
  const motion = new NpcMotion(dna);
  const legs = weaverLegs(height, hipY);
  const tips = (clip: NpcClip, phase: number, speed?: number): Vec3[] => {
    const placed = placeBones(joints, motion.at({ clip, phase, time: 0, ...(speed ? { speed } : {}) }), rig);
    return legs.map(({ id, points }) => {
      const { at, turn } = placed[rig.index(`${id}Tarsus`)]!;
      return add(at, rotate(turn, sub(points[3], points[2])));
    });
  };
  return { joints, rig, motion, tips, height, legs };
}

describe('the eight legs of a weaver', () => {
  it('each have three bones of their own that move their shells and nothing else', () => {
    for (const level of ['near', 'middle', 'far'] as const) {
      const { rig, legs } = stand(folk[1]!);
      const mesh = buildMesh(folk[1]!, level);
      for (const { id } of legs) for (const segment of ['Femur', 'Tibia', 'Tarsus']) {
        const bone = rig.levels[level].indexOf(rig.index(id + segment));
        expect(bone, `${level} ${id}${segment}`).toBeGreaterThanOrEqual(0);
        const shares = mesh.skinWeight.filter((share, k) => share > 0 && mesh.skinIndex[k] === bone);
        expect(shares.length).toBeGreaterThan(8);
        expect(shares.every((share) => share === 1)).toBe(true);
      }
    }
  });

  it.each(['walk', 'run'] as const)('stand where they are set down in a %s, at any speed, and at least three hold the body', (clip) => {
    for (const dna of folk) {
      const { motion, tips, height } = stand(dna);
      for (const share of [0.5, 1, 1.3]) {
        const speed = share * (clip === 'walk' ? motion.pace : motion.runPace);
        const rate = motion.stepRate(clip, speed);
        const step = 1 / 64;
        for (let phase = 0; phase < 1; phase += step) {
          const [now, next] = [tips(clip, phase, speed), tips(clip, phase + step, speed)];
          const down = now.map((tip, i) => tip[1] < 0.006 * height && next[i]![1] < 0.006 * height);
          expect(down.filter(Boolean).length, `${clip} ${phase}`).toBeGreaterThanOrEqual(3);
          now.forEach((tip, i) => {
            expect(tip[1]).toBeGreaterThan(-0.002 * height);
            if (!down[i]) return;
            // The ground goes back under them by as much as the body goes on.
            const slid = Math.hypot(next[i]![0] - tip[0], next[i]![2] - tip[2] + (speed / rate) * step);
            expect(slid, `${clip} ${share} ${phase} ${i}`).toBeLessThan(0.004 * height);
          });
        }
      }
    }
  });

  it('never stretch, and bend at their joints without tearing, in every clip', () => {
    const dna = folk[1]!;
    const { joints, rig, motion, legs } = stand(dna);
    const mesh = buildMesh(dna, 'middle');
    for (const clip of NPC_CLIPS) for (const phase of [0, 0.25, 0.5, 0.75, 1]) {
      const pose = motion.at({ clip, phase, time: 0 });
      const placed = placeBones(joints, pose, rig);
      for (const { id, lengths } of legs) {
        const [femur, tibia, tarsus] = ['Femur', 'Tibia', 'Tarsus'].map((name) => placed[rig.index(id + name)]!.at) as [Vec3, Vec3, Vec3];
        expect(length(sub(tibia, femur))).toBeCloseTo(lengths[0], 5);
        expect(length(sub(tarsus, tibia))).toBeCloseTo(lengths[1], 5);
        // Knees stand above what they join.
        expect(tibia[1]).toBeGreaterThan(Math.min(femur[1], tarsus[1]));
      }
      expect(strainOf(mesh, joints, rig, pose).stretched, `${clip} ${phase}`).toBeLessThan(0.02);
    }
  });

  it('follow the ground under each of them', () => {
    const { joints, rig, motion, legs } = stand(folk[3]!);
    const slope = (x: number): number => x * 0.12;
    const placed = placeBones(joints, motion.at({ clip: 'guard', phase: 0, time: 0, ground: { origin: [0, 0, 0], yaw: 0, sample: (x) => ({ height: slope(x), normal: [0, 1, 0] }) } }), rig);
    for (const { id, points } of legs) {
      const { at, turn } = placed[rig.index(`${id}Tarsus`)]!;
      const tip = add(at, rotate(turn, sub(points[3], points[2])));
      expect(tip[1]).toBeCloseTo(slope(tip[0]) + points[3][1], 2);
    }
  });
});
