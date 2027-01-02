import { lerp, smooth, type Vec3 } from '../vec';
import type { Figure } from './Figure';

/** Height in heads from which on a neck runs into the shoulders, and where it ends. */
const FREE = -0.53;
const END = -0.86;
/** How far behind the middle of the head a neck stands, in heads. */
const BEHIND = -0.115;

/** How far a point of the neck has run into the shoulders, 0 to 1, by its height in heads. */
export const sunk = (y: number): number => smooth(FREE, END, y);

interface NeckFoot {
  readonly y: number;
  /** How far forward its middle is. */
  readonly z: number;
  readonly side: (sunk: number) => number;
  readonly deep: (sunk: number, front: boolean) => number;
}

/** Where the neck of an anatomical head goes into the trunk. */
export function neckFoot(figure: Figure): NeckFoot {
  const { torso, frame, dna } = figure;
  const radius = 0.084 * frame.wide * dna.body.neck;
  // Its rim stays inside the shoulders, however thick the neck.
  const yoke = torso.ring(0.96, -0.012);
  const rim = Math.min(radius * 1.35, yoke.side);
  return {
    y: torso.y(0.945) - (dna.appearance?.revision === 4 ? 0.003 : 0), z: torso.ring(1.02).c[2],
    side: (s) => lerp(radius, rim, s ** 4),
    deep: (s, front) => lerp(radius, Math.min(radius, front ? yoke.front : yoke.back ?? yoke.front), s ** 4)
  };
}

/** Moves a point level outward until it is `clear` metres outside the neck of an anatomical head. */
export function outsideNeck(figure: Figure): (p: Vec3, clear: number) => Vec3 {
  const { head, frame } = figure;
  if (!head.form) return (p) => p;
  const [broad, thick, voice] = head.form.anatomy.neck;
  const h = frame.headHeight;
  const foot = neckFoot(figure);
  const top = head.world([0, 0, BEHIND]);
  const level = (y: number): number => lerp(head.world([0, y, 0])[1], foot.y, sunk(y));
  return (p, clear) => {
    let [low, high] = [END, FREE];
    for (let i = 0; i < 12; i += 1) {
      const middle = (low + high) / 2;
      if (level(middle) < p[1]) low = middle;
      else high = middle;
    }
    const s = sunk(low);
    const z = p[2] - lerp(top[2], foot.z, s);
    const front = z > 0;
    const side = lerp(broad * h, foot.side(s), s) + clear;
    const deep = lerp((thick + (front ? voice : 0)) * h, foot.deep(s, front), s) + clear;
    const share = Math.hypot(p[0] / side, z / deep);
    if (share >= 1 || share === 0) return p;
    // Higher up the head itself says where the skin is.
    const out = lerp(1, 1 / share, smooth(0, 0.1, s));
    return [p[0] * out, p[1], p[2] + z * (out - 1)];
  };
}
