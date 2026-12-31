import { clamp, lerp, smooth } from '../vec';
import { armBetween, type ArmAt, type Stance } from './Stance';

/** When the body begins to go over and when it is down, as shares of the clip. */
const TIPS = 0.12, DOWN = 0.66;
/** How far the knees give on the way and how far they stay bent, and how high hips and heels lie, in leg lengths. */
const BUCKLE = 0.24, BENT = 0.1, HIPS = 0.21, HEELS = 0.07;
const FLUNG: ArmAt = { reach: [0.46, 0.2, 0.42], pole: [0.6, -0.5, -0.6], grasp: 'free', curl: 0.3 };
// What they held lies flat beside them.
const DROPPED: ArmAt = { ...FLUNG, aside: -Math.PI / 2 };
const LYING = { Left: { ...DROPPED, reach: [0.5, -0.62, -0.17] }, Right: { ...DROPPED, reach: [0.72, -0.3, -0.12] } } as const;

/** The knees give, the body goes over backwards with its arms flung out, and lies there. */
export function fallen(p: number, base: Stance): Stance {
  const falling = clamp((p - TIPS) / (DOWN - TIPS)), over = falling ** 2;
  const buckled = smooth(0, 0.36, p) * smooth(DOWN, 0.36, p), jolt = smooth(DOWN, DOWN + 0.07, p) * smooth(DOWN + 0.2, DOWN + 0.07, p);
  const calm = 1 - smooth(0, 0.3, p), flung = smooth(0, 0.4, p), rest = smooth(0.4, DOWN, p);
  const arm = (side: 'Left' | 'Right'): ArmAt => armBetween(armBetween(base.arms[side], FLUNG, flung), LYING[side], rest);
  const foot = (side: 'Left' | 'Right') => {
    const { at, out } = base.feet[side], spread = side === 'Left' ? 0.06 : 0.12;
    return { at: [lerp(at[0], spread, over), at[1], lerp(at[2], HEELS, over)] as const, pitch: 0, out: lerp(out, 0.5, over) };
  };
  return {
    hip: [base.hip[0] * calm, base.hip[1] * calm - BUCKLE * buckled - BENT * over, base.hip[2] * calm + HIPS * over],
    hipTurn: [base.hipTurn[0] * calm, base.hipTurn[1] * calm, base.hipTurn[2] * calm],
    chest: [lerp(base.chest[0], 0.24, buckled) * (1 - over) + 0.05 * jolt, base.chest[1] * calm + 0.05 * over, base.chest[2] * calm],
    head: [lerp(base.head[0] * calm, -0.04, over) + 0.3 * buckled + 0.12 * jolt, lerp(base.head[1], 0.5, over), 0],
    feet: { Left: foot('Left'), Right: foot('Right') },
    arms: { Left: arm('Left'), Right: arm('Right') },
    over: over * Math.PI / 2
  };
}
