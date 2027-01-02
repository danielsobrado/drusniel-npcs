import { multiply, normalize, type Quat, type Vec3 } from '../vec';

export interface SwingTwist {
  readonly swing: Quat;
  readonly twist: Quat;
  /** Signed shortest-arc twist angle in radians in [-pi, pi]. */
  readonly angle: number;
}

const IDENTITY: Quat = [0, 0, 0, 1];

export const conjugate = (q: Quat): Quat => [-q[0], -q[1], -q[2], q[3]];

/**
 * Decomposes unit quaternion `q = swing ⊗ twist` around local longitudinal `axis`.
 * Guards 180-degree pure-swing singularities (||v|| < 1e-6) and enforces `twist.w >= 0`
 * for shortest-arc twist angles in [-pi, pi].
 */
export function swingTwist(q: Quat, axis: Vec3): SwingTwist {
  const [ax, ay, az] = normalize(axis);
  const proj = q[0] * ax + q[1] * ay + q[2] * az;
  const vx = ax * proj;
  const vy = ay * proj;
  const vz = az * proj;
  const vw = q[3];
  const len = Math.hypot(vx, vy, vz, vw);
  if (len < 1e-6) {
    return { swing: q, twist: IDENTITY, angle: 0 };
  }
  const s0 = vw < 0 ? -1 : 1;
  const inv = s0 / len;
  const twist: Quat = [vx * inv, vy * inv, vz * inv, vw * inv];
  const swing = multiply(q, conjugate(twist));
  const twistDot = twist[0] * ax + twist[1] * ay + twist[2] * az;
  const angle = 2 * Math.atan2(twistDot, twist[3]);
  return { swing, twist, angle };
}
