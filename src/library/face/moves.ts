import { moods } from '../../config/face-motion.generated.json';
import { clamp, lerp, smooth, type Vec3 } from '../vec';
import type { Anatomy } from './Anatomy';
import { slitAt } from './features';

/** How far the jaw is open, and how strongly the lips make a shape: 0 to 1 each. Named as the moods of today's face. */
export interface FaceMoves {
  readonly blink?: number;
  readonly sad?: number;
  readonly angry?: number;
  readonly surprised?: number;
  readonly pained?: number;
  /** Head-local target in head heights, or parallel yaw and elevation in radians. */
  readonly target?: Vec3;
  readonly gaze?: readonly [number, number];
  readonly open?: number;
  readonly smile?: number;
  readonly round?: number;
  readonly wide?: number;
  readonly snarl?: number;
}

/** Where the jaw turns, and how far it goes when it is wide open. */
export const HINGE = [-0.07, 0.0] as const;
export const WIDEST = 0.34;
/** As it opens it also slides forward. */
export const SLIDE = 0.075;

const bump = (value: number, reach: number): number => Math.exp(-((value / reach) ** 2));

/** How much of the way the two lips part at `s`, from the middle (0) to the corner (1). */
const parting = (s: number): number => Math.sqrt(Math.max(0, 1 - s * s));

/** A place on the slit or behind it goes with the lip it belongs to; both meet at the corner. */
export const lipJaw = (s: number, top: boolean): number => (top ? 0.5 * (1 - parting(s)) : 0.5 + 0.5 * parting(s));

/** A place on the lips: from the middle (0) to the corners (1, -1), on the upper or the lower one. */
export interface LipPlace { readonly s: number; readonly top: boolean }

/** How much of the way a place on the skin goes with the jaw. `lip` says where on the lips it is, if it is. */
export function skinJaw(anatomy: Anatomy, [x, y, z]: Vec3, lip?: LipPlace): number {
  const { mouth: { half }, jaw: { chin } } = anatomy;
  const s = lip ? Math.abs(lip.s) : Math.abs(x) / half;
  const corner = slitAt(anatomy, 1);
  // Beyond the corner of the mouth the jaw parts from the cheek along a line to its hinge.
  const back = Math.min(1, Math.max(0, (corner[2] - z) / (corner[2] - HINGE[1])));
  const line = s < 1 ? slitAt(anatomy, s)[1] : lerp(corner[1], HINGE[0], back);
  const spread = 0.0485 + 0.0365 * back;
  const under = lip ? Math.abs(line - y) * (lip.top ? -1 : 1) : line - y;
  const meet = 0.5 * (1 - parting(Math.min(1, s))) * Math.exp(-Math.abs(under) / spread);
  const follows = under > 0 ? 1 - meet : meet;
  return follows * smooth(-0.07, 0.08, z) * smooth(chin[1] - 0.26, chin[1] - 0.05, y);
}

/** What the moods do to the mouth, all together. More than one whole mood is shared out between them. */
function moodMouth(moves: FaceMoves) {
  const sum = { frown: 0, stretch: 0, lift: 0, cheek: 0, pout: 0 };
  const keys = Object.keys(sum) as (keyof typeof sum)[];
  let total = 0;
  for (const name of Object.keys(moods) as (keyof typeof moods)[]) {
    const share = clamp(moves[name] ?? 0);
    total += share;
    for (const key of keys) sum[key] += share * moods[name][key];
  }
  for (const key of keys) sum[key] /= Math.max(1, total);
  return sum;
}

/**
 * Where a place goes. `jaw` is how much of it goes with the jaw, `soft` whether the lips' shapes move it: teeth only turn
 * with the jaw. As the jaw turns about one axis, a bone and `jaw` as its weight do the same.
 */
export function mover(anatomy: Anatomy, moves: FaceMoves): (p: Vec3, jaw: number, soft: boolean) => Vec3 {
  const { open = 0, smile = 0 } = moves;
  const mood = moodMouth(moves);
  const { frown } = mood;
  const round = Math.max(moves.round ?? 0, mood.pout);
  const wide = Math.max(moves.wide ?? 0, mood.stretch);
  const snarl = Math.max(moves.snarl ?? 0, mood.lift);
  const { mouth: { at: [my, mz], half }, nose } = anatomy;
  const [sin, cos] = [Math.sin(WIDEST * open), Math.cos(WIDEST * open)];
  const size = half / 0.108;
  // Lips cannot draw in past tusks.
  const purse = anatomy.tusk[0] > 0 ? 0.2 : 0.49;
  // An O is as high as it is wide, but closed lips that purse stay closed.
  const ring = round * smooth(0, 0.3, open);
  const tall = ring * 0.02 * size;
  const level = slitAt(anatomy, 1)[1];
  return ([x, y, z], jaw, soft) => {
    let [dx, dy, dz] = [0, 0, 0];
    if (soft && z > 0) {
      const side = Math.sign(x);
      const s = Math.abs(x) / half;
      const deep = smooth(mz - 0.22, mz - 0.08, z);
      const near = bump(y - my, 0.075);
      const corner = bump(s - 1, 0.55) * bump(y - my, 0.07) * deep;
      const cheek = bump(Math.abs(x) - half * 1.35, 0.075) * bump(y - my - 0.13, 0.075) * deep;
      // As much at the corners as in the middle, or an O would come to a point.
      const lips = bump(Math.max(0, s - 0.5), 1.1) * near * deep;
      // Out along the face is also back, as the mouth lies on a curve.
      const out = corner * size * (smile * 0.021 + wide * 0.017) - Math.abs(x) * purse * round * lips;
      dx = out * side;
      dz = -out * Math.min(0.7, Math.abs(x) * 6.2) + round * lips * 0.026 + cheek * (smile * 0.014 + mood.cheek * 0.012);
      dy = smile * (corner * 0.024 + cheek * 0.02) + mood.cheek * cheek * 0.016 - wide * corner * 0.003 - frown * (corner * 0.021 - bump(s, 0.6) * near * deep * 0.004) + tall * (1 - 2 * jaw) * lips;
      if (ring > 0) dy += ring * 0.6 * (level - slitAt(anatomy, Math.min(1, s))[1]) * lips;
      // The upper lip is drawn up beside the nose.
      const lift = snarl * (1 - jaw) * bump(s - 0.45, 0.42) * smooth(nose.tip[0] + 0.09, my + 0.03, y) * deep;
      dy += lift * 0.026;
      dz += lift * 0.004;
    }
    const [px, py, pz] = [x + dx, y + dy, z + dz];
    if (jaw === 0 || open === 0) return [px, py, pz];
    const [v, w] = [py - HINGE[0], pz - HINGE[1]];
    return [px, lerp(py, HINGE[0] + v * cos - w * sin, jaw), lerp(pz, HINGE[1] + v * sin + w * cos + SLIDE * open, jaw)];
  };
}
