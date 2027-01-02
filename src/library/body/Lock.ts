import type { Figure } from './Figure';
import { add, along, clamp, length, lerp, mix3, normalize, scale, smooth, sub, type Vec3 } from '../vec';
import { jointOf } from '../rig/Frame';
import { tube, type Weights } from './MeshDraft';

export interface LockShape {
  /** In heads. */
  readonly length: number;
  readonly width: number;
  readonly thick: number;
  /** How soon it falls: 0 stands off, 1 hangs. */
  readonly gravity: number;
  readonly curl?: number;
  /** Ridges round it, for a tail that is many strands. */
  readonly strands?: number;
  /** Turns of a plait, over its length. */
  readonly plaits?: number;
  /** How far off the skin and the clothes it stays, in heads. */
  readonly lift?: number;
  readonly taper?: number;
}

const STEPS = 14;

/** Keeps a point outside head, trunk and shoulders. */
export function keepOff(figure: Figure, p: Vec3, lift: number): Vec3 {
  const { head, torso, frame } = figure;
  for (const {centre,radius} of figure.earBounds) {
    const delta = sub(p,centre);
    const reach = radius+lift;
    if (length(delta) >= reach) continue;
    // Hair parts at an ear as it does at a shoulder: it goes behind it or before it, never out over it.
    const deep = Math.sqrt(Math.max(0,reach*reach-delta[0]*delta[0]-delta[1]*delta[1]));
    p = [p[0],p[1],centre[2]+(delta[2] > reach*0.4 ? deep : -deep)];
  }
  const near = head.distance(p);
  if (near < lift) return along(p, head.normal(head.local(p)), lift - near);
  const share = torso.share(p[1]);
  if (share > 1.12) return p;
  const body = torso.ring(share, lift + 0.012 * frame.wide);
  const [x, z] = [p[0] / body.side, (p[2] - body.c[2]) / (p[2] > body.c[2] ? body.front : body.back ?? body.front)];
  // It lies before the chest or behind the back, whichever is nearer.
  const deep = Math.sqrt(Math.max(0, 1 - x * x)) * (z > -0.15 ? body.front : -(body.back ?? body.front));
  let next: Vec3 = Math.hypot(x, z) < 1 && share > 0.1 ? [p[0], p[1], body.c[2] + deep] : p;
  if (figure.cover && share > 0.05 && share <= 1.05) {
    const garment = figure.cover.near(next);
    if (garment.d < lift) next = along(next, garment.n, lift - garment.d);
  }
  const { wear } = figure.dna;
  const shoulderPad =
    wear.top === 'plate' || wear.over === 'mantle' || wear.over === 'shawl'
      ? 0.028 * frame.wide
      : wear.back === 'cape'
        ? 0.014 * frame.wide
        : 0;
  for (const side of ['Left', 'Right']) {
    const shoulder = jointOf(frame, `${side}Arm`);
    const away = sub(next, shoulder);
    const reach = 0.066 * frame.wide + shoulderPad + lift;
    if (length(away) >= reach) continue;
    // Hair parts at a shoulder: it falls before it or behind, never off its end.
    const over = Math.max(away[1], 0);
    const deep = Math.sqrt(Math.max(0, reach * reach - over * over - away[0] * away[0] * 0.5));
    next = [next[0] - away[0] * 0.15, next[1], shoulder[2] + (away[2] > 0.012 ? deep : -deep)];
  }
  return next;
}

/** How hair moves: with the head above, with the chest where it lies on it. */
export function hairWeights(figure: Figure, y: number, root = 'Head'): Weights {
  const { frame } = figure;
  const down = smooth(frame.neckY + frame.headHeight * 0.18, frame.neckY - frame.headHeight * 0.55, y);
  return [[root, 1 - down], ['Spine2', down]];
}

/** The way a lock falls from a root, over whatever is beneath it. In metres. */
export function fall(figure: Figure, root: Vec3, start: Vec3, shape: LockShape, seed: number): Vec3[] {
  const h = figure.frame.headHeight;
  const step = (shape.length * h) / STEPS;
  const path = [root];
  let way = normalize(start);
  for (let i = 1; i <= STEPS; i += 1) {
    const last = path[path.length - 1] as Vec3;
    const sway = (shape.curl ?? 0) * Math.sin(i * 1.1 + seed * 40);
    way = normalize(add(way, [sway * 0.3, -shape.gravity * 0.55, sway * 0.2]));
    const next = keepOff(figure, along(last, way, step), (shape.lift ?? 0.02) * h);
    way = normalize(mix3(way, normalize(sub(next, last)), 0.25));
    path.push(next);
  }
  return path;
}

/** One tapering strand of hair along a path. */
export function lock(figure: Figure, path: readonly Vec3[], shape: LockShape, facing: Vec3, root = 'Head', zone: 'hair' | 'leather' = 'hair'): void {
  const h = figure.frame.headHeight;
  const at = (v: number): Vec3 => {
    const x = v * (path.length - 1);
    const i = Math.min(path.length - 2, Math.floor(x));
    return mix3(path[i] as Vec3, path[i + 1] as Vec3, x - i);
  };
  const rows = figure.count(shape.plaits ? shape.plaits * 6 : Math.max(8, shape.length * 13), 3);
  const strands = figure.far ? 0 : shape.strands ?? 0;
  tube(figure.draft, {
    zone, cols: figure.count(strands > 0 ? strands * 4 : 8, 4), rows, facing, caps: figure.near ? ['round', 'round'] : ['open', 'open'],
    swell: (angle, v) => {
      const plait = shape.plaits && !figure.far ? shape.thick * h * 0.34 * Math.sin(v * shape.plaits * Math.PI * 2 + Math.sin(angle) * 1.9) : 0;
      const ridge = strands > 0 && !shape.plaits ? shape.width * h * 0.13 * Math.sin(angle * strands + v * 5) : 0;
      return plait + ridge * Math.sin(Math.PI * clamp(v * 0.9 + 0.1));
    }
  }, (v) => {
    const c = at(v);
    const end = shape.taper ?? 1;
    // Away from near by its root is under the hair anyway, and its last ring closes the tip.
    const size = lerp(0.7, 1, smooth(0, 0.18, v)) * (1 - end * smooth(0.35, 1, v) * 0.84) * (figure.near || v < 1 ? 1 : 0.12);
    const tipFade = smooth(0.58, 1, v);
    const feather = zone === 'hair' && !shape.plaits && !figure.far && tipFade > 0.02
      ? (angle: number) => clamp(0.12 + 0.72 * tipFade + 0.36 * Math.abs(Math.sin(angle)) ** 1.6 * smooth(0.45, 0.85, v), 0, 1)
      : 0;
    return { c, front: shape.thick * h * size, side: shape.width * h * size, w: hairWeights(figure, c[1], root), shade: lerp(0.62, 1, smooth(0, 0.4, v)), edge: feather };
  });
}

export const away = (figure: Figure, p: Vec3): Vec3 => normalize(sub(p, along(figure.frame.headCentre, [0, 1, 0], -0.1 * figure.frame.headHeight)));
export const tangent = (way: Vec3, out: Vec3): Vec3 => normalize(sub(way, scale(out, way[0] * out[0] + way[1] * out[1] + way[2] * out[2])));
