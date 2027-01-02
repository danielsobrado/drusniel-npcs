import { axisAngle, clamp, type Quat } from '../vec';

export interface RbfPose {
  readonly quat: Quat;
  /** Output corrective weight for this authored pose [0..1]. */
  readonly gain: number;
  /** Compact-support radius in radians for the Wendland C2 kernel. */
  readonly radius: number;
}

/** Compact-support Wendland C2 kernel: (1 - r)_+^4 * (4r + 1). Strictly local, zero overshoot. */
export function wendlandC2(distance: number, radius: number): number {
  if (distance >= radius || radius <= 1e-6) return 0;
  const r = distance / radius;
  const t = 1 - r;
  return t * t * t * t * (4 * r + 1);
}

/** SO(3) geodesic rotation angle between two unit quaternions in [0, pi]: 2 * arccos(|q1 · q2|). */
export function quatGeodesic(a: Quat, b: Quat): number {
  const d = Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]);
  return 2 * Math.acos(clamp(d, 0, 1));
}

/** Evaluates a compact per-joint Wendland RBF pose driver (~200 FLOPs). */
export function evaluateRbf(q: Quat, poses: readonly RbfPose[]): number {
  let num = 0;
  let den = 0;
  for (let i = 0; i < poses.length; i += 1) {
    const pose = poses[i]!;
    const w = wendlandC2(quatGeodesic(q, pose.quat), pose.radius);
    if (w <= 0) continue;
    num += w * pose.gain;
    den += w;
  }
  return den > 1e-6 ? clamp(num / den, 0, 1) : 0;
}

const DEG = Math.PI / 180;
const REST: Quat = [0, 0, 0, 1];

function shoulderPoses(sign: 1 | -1): readonly RbfPose[] {
  return [
    { quat: REST, gain: 0, radius: 75 * DEG },
    { quat: axisAngle([0, 0, 1], sign * 90 * DEG), gain: 0.85, radius: 85 * DEG },
    { quat: axisAngle([0, 0, 1], sign * 145 * DEG), gain: 1.0, radius: 90 * DEG },
    { quat: axisAngle([1, 0, 0], -90 * DEG), gain: 0.75, radius: 85 * DEG },
    { quat: axisAngle([1, 0, 0], 45 * DEG), gain: 0.55, radius: 42 * DEG },
    { quat: axisAngle([0, 1, 0], sign * 70 * DEG), gain: 0.45, radius: 65 * DEG }
  ];
}

function hipPoses(sign: 1 | -1): readonly RbfPose[] {
  return [
    { quat: REST, gain: 0, radius: 65 * DEG },
    { quat: axisAngle([1, 0, 0], -85 * DEG), gain: 0.85, radius: 80 * DEG },
    { quat: axisAngle([1, 0, 0], -120 * DEG), gain: 1.0, radius: 90 * DEG },
    { quat: axisAngle([0, 0, 1], sign * 50 * DEG), gain: 0.65, radius: 46 * DEG },
    { quat: axisAngle([1, 0, 0], 35 * DEG), gain: 0.4, radius: 32 * DEG }
  ];
}

const LEFT_SHOULDER = shoulderPoses(1);
const RIGHT_SHOULDER = shoulderPoses(-1);
const LEFT_HIP = hipPoses(1);
const RIGHT_HIP = hipPoses(-1);

export const evalShoulderRbf = (q: Quat, side: 'Left' | 'Right'): number =>
  evaluateRbf(q, side === 'Left' ? LEFT_SHOULDER : RIGHT_SHOULDER);

export const evalHipRbf = (q: Quat, side: 'Left' | 'Right'): number =>
  evaluateRbf(q, side === 'Left' ? LEFT_HIP : RIGHT_HIP);
