import { limits } from '../../config/locomotion.generated.json';
import { clamp } from '../vec';

const radians = Object.fromEntries(
  Object.entries(limits).map(([key, pair]) => [key, pair.map((deg) => (deg * Math.PI) / 180)])
) as Record<keyof typeof limits, number[]>;

export function limit(key: keyof typeof limits, angle: number): number {
  const pair = radians[key];
  return clamp(angle, pair[0]!, pair[1]!);
}

export function reachFor(key: 'elbow' | 'knee', a: number, b: number, distance: number): number {
  const length = (angle: number) => Math.sqrt(a * a + b * b + 2 * a * b * Math.cos(angle));
  const pair = radians[key];
  return clamp(distance, length(pair[1]!), length(pair[0]!));
}
