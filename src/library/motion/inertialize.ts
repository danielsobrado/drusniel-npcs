import { clamp, conjugate, multiply, nlerp, type Quat } from '../vec';
import type { NpcPose } from './solve';

const IDENTITY: Quat = [0, 0, 0, 1];

/**
 * C2-continuous quintic inertialization decay curve: f(0) = 1, f(1) = 0,
 * with f'(0) = f'(1) = f''(0) = f''(1) = 0 (zero velocity and acceleration snaps).
 */
export function inertialDecay(u: number): number {
  const t = clamp(u, 0, 1);
  return 1 - t * t * t * (10 + t * (-15 + 6 * t));
}

export interface InertialOffset {
  readonly turns: Float32Array;
  readonly hip: Float32Array;
  readonly jawSlide: number;
}

/** Captures the instantaneous pose delta `source - target` (as quaternion offsets `target^-1 ⊗ source`). */
export function captureInertialOffset(source: NpcPose, target: NpcPose): InertialOffset {
  const count = Math.min(source.turns.length, target.turns.length);
  const turns = new Float32Array(count);
  for (let i = 0; i < count; i += 4) {
    const sQ: Quat = [source.turns[i]!, source.turns[i + 1]!, source.turns[i + 2]!, source.turns[i + 3]!];
    const tQ: Quat = [target.turns[i]!, target.turns[i + 1]!, target.turns[i + 2]!, target.turns[i + 3]!];
    const delta = multiply(conjugate(tQ), sQ);
    // Shortest-arc hemisphere alignment so inertial decay never spins the long way round.
    const sign = delta[3] < 0 ? -1 : 1;
    turns[i] = delta[0] * sign;
    turns[i + 1] = delta[1] * sign;
    turns[i + 2] = delta[2] * sign;
    turns[i + 3] = delta[3] * sign;
  }
  const hip = new Float32Array(3);
  for (let k = 0; k < 3; k += 1) hip[k] = (source.hip[k] ?? 0) - (target.hip[k] ?? 0);
  const jawSlide = (source.jawSlide ?? 0) - (target.jawSlide ?? 0);
  return { turns, hip, jawSlide };
}

/** Applies a decayed inertial offset onto `target` at normalized transition progress `u in [0, 1]`. */
export function applyInertialOffset(target: NpcPose, offset: InertialOffset, u: number): NpcPose {
  const w = inertialDecay(u);
  if (w <= 1e-5) return target;
  const turns = new Float32Array(target.turns.length);
  for (let i = 0; i < target.turns.length; i += 4) {
    const tQ: Quat = [target.turns[i]!, target.turns[i + 1]!, target.turns[i + 2]!, target.turns[i + 3]!];
    const dQ: Quat = [offset.turns[i]!, offset.turns[i + 1]!, offset.turns[i + 2]!, offset.turns[i + 3]!];
    const decayed = nlerp(IDENTITY, dQ, w);
    const out = multiply(tQ, decayed);
    turns[i] = out[0];
    turns[i + 1] = out[1];
    turns[i + 2] = out[2];
    turns[i + 3] = out[3];
  }
  const hip = new Float32Array([
    target.hip[0]! + offset.hip[0]! * w,
    target.hip[1]! + offset.hip[1]! * w,
    target.hip[2]! + offset.hip[2]! * w
  ]);
  const jawSlide = target.jawSlide !== undefined ? target.jawSlide + offset.jawSlide * w : undefined;
  return jawSlide !== undefined ? { turns, hip, jawSlide } : { turns, hip };
}
