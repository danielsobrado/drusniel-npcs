import { segmentAxes, waistOf, weaverLegs, type WeaverLeg } from '../rig/weaver';
import { add, along, clamp, cross, lerp, mix3, normalize, profile, rotate, scale, smooth, sub, type Vec3 } from '../vec';
import type { RandomStream } from '../random';
import type { Figure } from './Figure';
import { curve } from './curve';
import { tube, type Weights } from './MeshDraft';

const range = (random: RandomStream, low: number, high: number): number => lerp(low, high, random.next());
/** Tubes start below, where nobody sees their seam. */
const BELOW: Vec3 = [0, -1, 0];
/** How far round from the ridge a point is that is `angle` from below. */
const offRidge = (angle: number): number => Math.abs(Math.PI - angle);
const HIPS: Weights = [['Hips', 1]];
const ABDOMEN: Weights = [['Abdomen', 1]];

/** Radii of the three bones of a leg, in heights. Shells are thin at a joint and swell beside it. */
const SHELLS = [
  profile([[0, 0.017], [0.07, 0.024], [0.3, 0.03], [0.62, 0.027], [0.86, 0.0215], [0.95, 0.0265], [1, 0.019]]),
  profile([[0, 0.014], [0.05, 0.019], [0.14, 0.0235], [0.2, 0.0155], [0.25, 0.019], [0.45, 0.0225], [0.75, 0.0165], [0.94, 0.0195], [1, 0.0135]]),
  profile([[0, 0.0095], [0.06, 0.013], [0.35, 0.0125], [0.6, 0.0125], [0.645, 0.007], [0.69, 0.0095], [0.92, 0.0065], [1, 0.0035]])
] as const;
/** Where the soft skin between two shells shows. */
const JOINTS = [[0, 1], [0, 0.2, 1], [0, 0.645]] as const;
const ROWS = [8, 11, 10] as const;
const BULGE = profile([[0, 0.032], [0.05, 0.062], [0.16, 0.112], [0.36, 0.152], [0.58, 0.156], [0.78, 0.122], [0.91, 0.066], [0.97, 0.036], [1, 0.022]]);

/** A stiff hair: a thin cone that leans the way the limb runs. */
function bristle(figure: Figure, at: Vec3, way: Vec3, long: number, w: Weights): void {
  const facing: Vec3 = Math.abs(way[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  tube(figure.draft, { zone: 'under', cols: 3, rows: 1, facing }, (v) => {
    const r = 0.0012 * (1 - v) * figure.frame.height;
    return { c: along(at, way, long * v), front: r, side: r, w };
  });
}

function shells(figure: Figure, leg: WeaverLeg): void {
  const { draft, frame: { height: h } } = figure;
  const random = figure.random(`bristles.${leg.id}`);
  const stout = [1.12, 1, 0.94, 1.08][leg.pair]!;
  // What the body holds of a leg: the socket it turns in.
  const [socket] = leg.points;
  const root = along(socket, leg.out, -0.055 * h);
  if (figure.near) tube(draft, { zone: 'fur', cols: 8, rows: 2, facing: [0, 1, 0], caps: ['open', 'round'] }, (v) => {
    const r = lerp(0.034, 0.0215, v) * stout * h;
    return { c: mix3(root, socket, v), front: r, side: r, w: HIPS, shade: lerp(0.55, 0.9, v), edge: 0.5 * smooth(0.6, 1, v) };
  });
  SHELLS.forEach((shell, k) => {
    const [from, to] = [leg.points[k]!, leg.points[k + 1]!];
    const w: Weights = [[leg.id + ['Femur', 'Tibia', 'Tarsus'][k], 1]];
    const way = normalize(sub(to, from));
    const long = leg.lengths[k]!;
    const up = rotate(segmentAxes(way, leg.out), [0, 1, 0]);
    const bow = [0.02, 0.012, -0.008][k]! * h;
    const middle = (v: number): Vec3 => along(along(from, way, long * v), up, bow * Math.sin(Math.PI * v));
    const radius = (v: number): number => shell(v)[0]! * stout * h;
    const soft = (v: number): number => Math.max(...JOINTS[k]!.map((joint) => smooth(0.05, 0.012, Math.abs(v - joint))));
    tube(draft, { zone: 'fur', cols: figure.count(7, 4), rows: figure.count(ROWS[k]!, k === 0 ? 2 : 3), facing: scale(up, -1), caps: ['open', figure.near ? 'round' : 'open'] }, (v) => {
      const r = radius(v);
      return { c: middle(v), front: r * 1.08, side: r * 0.94, w, shade: 1 - 0.5 * soft(v), edge: (angle) => clamp(0.75 * soft(v) + 0.35 * smooth(2.2, 3, offRidge(angle))) };
    });
    if (!figure.near) return;
    const side = cross(way, up);
    for (let i = 0; i < [8, 8, 6][k]!; i += 1) {
      const [v, turn] = [range(random, 0.08, 0.95), range(random, 0, Math.PI * 2)];
      const out = normalize(add(scale(up, Math.cos(turn)), scale(side, Math.sin(turn))));
      bristle(figure, along(middle(v), out, radius(v) * 0.85), normalize(add(out, scale(way, range(random, 0.5, 1.1)))), range(random, 0.013, 0.03) * h, w);
    }
    if (k === 2) for (const sign of [1, -1]) tube(draft, { zone: 'horn', cols: 4, rows: 2, facing: up }, (v) => {
      const r = 0.003 * (1 - v) * h;
      const c = add(along(to, way, -0.012 * h * (1 - v)), add(scale(leg.out, 0.014 * h * Math.sin(v * 1.6)), scale(side, sign * 0.006 * h * v)));
      return { c: [c[0], Math.max(c[1], r), c[2]], front: r, side: r, w };
    });
  });
}

/** Markings of an abdomen as shares of the pale colour, by the angle from its ridge and the place along it. */
const MARKINGS: readonly ((angle: number, v: number) => number)[] = [
  // A leaf with a scalloped rim.
  (a, v) => { const rim = (0.42 + 0.14 * Math.abs(Math.sin(v * 13))) * Math.sin(Math.PI * clamp(v * 1.05)); return smooth(0.1, 0.04, Math.abs(a - rim)) + 0.5 * smooth(0.1, 0.02, a) * smooth(0.9, 0.6, v); },
  // Chevrons that point ahead.
  (a, v) => smooth(0.25, 0.6, Math.sin((v - a * 0.16) * 34)) * smooth(0.95, 0.7, a) * smooth(0.12, 0.25, v),
  // Two rows of spots.
  (a, v) => smooth(0.36, 0.2, Math.hypot((a - 0.52) * 1.5, ((v * 5.5) % 1) - 0.5)) * smooth(0.1, 0.2, v) * smooth(0.92, 0.8, v),
  // An hourglass.
  (a, v) => smooth(0.05, -0.03, a - (0.07 + 1.5 * Math.abs(v - 0.5))) * smooth(0.27, 0.22, Math.abs(v - 0.5))
];

function abdomen(figure: Figure): void {
  const { draft, near, frame: { height: h, hipY } } = figure;
  const random = figure.random('abdomen');
  const marking = MARKINGS[Math.floor(range(random, 0, MARKINGS.length - 0.001))]!;
  const full = range(random, 0.92, 1.08);
  const waist = waistOf(h, hipY);
  const middle = (v: number): Vec3 => [0, waist[1] + (0.05 * Math.sin(Math.PI * v) - 0.035 * v) * h, waist[2] + 0.03 * h - 0.5 * h * v];
  const radius = (v: number): number => BULGE(v)[0]! * full * h;
  tube(draft, { zone: 'fur', cols: figure.count(32, 9), rows: figure.count(25, 6), facing: BELOW, caps: ['round', 'round'],
    // Pits where its muscles hold, in pairs along the ridge.
    swell: (angle, v) => { const a = offRidge(angle); return -0.005 * h * smooth(0.3, 0.06, Math.hypot(a - 0.3, ((v * 4.5) % 1 - 0.5) * 0.9)) * smooth(0.12, 0.25, v) * smooth(0.85, 0.7, v); } }, (v) => {
    const r = radius(v);
    return { c: middle(v), front: r * 0.86, back: r * 0.94, side: r, w: ABDOMEN, shade: lerp(0.6, 1, smooth(0, 0.14, v)),
      edge: (angle) => { const a = offRidge(angle); return clamp(marking(a, v) * 0.95 + 0.4 * smooth(2.1, 2.9, a)); } };
  });
  // Spinnerets.
  const end = middle(1);
  for (const [x, y] of near ? [[0.014, 0.012], [-0.014, 0.012], [0.009, -0.008], [-0.009, -0.008]] as const : []) {
    tube(draft, { zone: 'under', cols: 5, rows: 2, facing: [0, 1, 0], caps: ['open', 'round'] }, (v) => {
      const r = lerp(0.0085, 0.004, v) * h;
      return { c: [x * h * (1 + v * 0.6), end[1] + (y + 0.012 * v) * h, end[2] + (0.012 - 0.045 * v) * h], front: r, side: r, w: ABDOMEN };
    });
  }
  if (near) for (let i = 0; i < 64; i += 1) {
    const [v, a] = [range(random, 0.06, 0.97), range(random, -2.2, 2.2)];
    const out: Vec3 = [Math.sin(a), Math.cos(a), 0];
    bristle(figure, along(middle(v), out, radius(v) * 0.9), normalize([out[0], out[1], -range(random, 0.6, 1.4)]), range(random, 0.014, 0.034) * h, ABDOMEN);
  }
}

/** The fore body: a low shell with a raised front, grooves that run to its middle, and the feelers before it. */
function foreBody(figure: Figure): void {
  const { frame, draft, torso } = figure;
  const { height: h, hipY } = frame;
  const along_ = (v: number): number => lerp(0.2, -0.2, v) * h;
  tube(draft, { zone: 'fur', cols: figure.count(28, 9), rows: figure.count(12, 4), facing: BELOW, caps: ['round', 'round'],
    swell: (angle, v) => {
      const a = offRidge(angle);
      const groove = Math.max(...[0.3, 0.45, 0.62, 0.8].map((at) => smooth(0.05, 0.012, Math.abs(v - lerp(0.52, at, smooth(0.2, 1.3, a))))));
      return -0.006 * h * groove * smooth(0.3, 0.7, a) * smooth(1.75, 1.4, a);
    } }, (v) => {
    const round = Math.sqrt(Math.max(0.1, 1 - Math.abs(v * 2 - 1) ** 2.6));
    return { c: [0, hipY * 0.93, along_(v)], front: 0.075 * h * round, back: 0.085 * h * round, side: lerp(0.115, 0.145, smooth(0, 0.6, v)) * h * round, square: 2.3, w: HIPS, shade: 0.94,
      edge: (angle) => { const a = offRidge(angle); return 0.7 * smooth(0.16, 0.06, Math.abs(a - 1.45)) + 0.45 * smooth(2.2, 2.8, a); } };
  });
  // The trunk grows out of the shell.
  tube(draft, { zone: 'fur', cols: figure.count(20, 8), rows: figure.count(8, 3), facing: [0, 0, -1], caps: ['open', 'open'] }, (v) => {
    const ring = torso.ring(lerp(0, 0.12, v));
    // Three plates, each over the next, and the last over the cloth.
    const wide = 1.42 + 0.35 * (1 - v) ** 2.2 + 0.12 * ((v * 3) % 1) * (v < 0.99 ? 1 : 0);
    return { c: [0, lerp(hipY * 1.02, hipY + frame.torso * 0.12, v), 0], front: (ring.back ?? ring.front) * 0.99 * wide, back: ring.front * 0.99 * wide, side: ring.side * 0.99 * wide, w: HIPS, shade: lerp(0.65, 1, (v * 3) % 1), edge: 0.45 * smooth(0.6, 1, (v * 3) % 1) };
  });
  for (const sign of [1, -1]) {
    const at = (x: number, y: number, z: number): Vec3 => [x * sign * h, hipY * y, z * h];
    const feeler = [at(0.06, 0.86, 0.17), at(0.085, 1.02, 0.25), at(0.08, 0.97, 0.32), at(0.06, 0.74, 0.355)];
    tube(draft, { zone: 'fur', cols: figure.count(6, 4), rows: figure.count(9, 4), facing: [0, -1, -0.2], caps: ['open', figure.near ? 'round' : 'open'] }, (v) => {
      const soft = Math.max(smooth(0.06, 0.02, Math.abs(v - 0.36)), smooth(0.06, 0.02, Math.abs(v - 0.68)));
      const r = lerp(0.0175, 0.0055, v ** 1.6) * (1 - 0.3 * soft) * h;
      return { c: curve(feeler, v), front: r, side: r, w: HIPS, shade: 1 - 0.4 * soft, edge: 0.6 * soft };
    });
    if (!figure.near) continue;
    // Jaws under the shell, each with a fang.
    tube(draft, { zone: 'fur', cols: figure.count(9, 5), rows: figure.count(5, 2), facing: [0, 0, 1], caps: ['round', 'round'] }, (v) => {
      const r = lerp(0.027, 0.017, v) * h;
      return { c: curve([at(0.027, 0.94, 0.185), at(0.029, 0.84, 0.215), at(0.026, 0.74, 0.212)], v), front: r, side: r * 0.9, w: HIPS, shade: 0.9 };
    });
    tube(draft, { zone: 'horn', cols: figure.count(6, 4), rows: figure.count(6, 3), facing: [0, 0, 1], caps: ['round', 'round'] }, (v) => {
      const r = lerp(0.0095, 0.0012, v) * h;
      return { c: curve([at(0.026, 0.74, 0.215), at(0.025, 0.66, 0.212), at(0.018, 0.61, 0.185)], v), front: r, side: r, w: HIPS };
    });
  }
}

/** The body of a spider under a trunk: shells on bones, in the plan of a real one. */
export function buildWeaverBody(figure: Figure): void {
  foreBody(figure);
  abdomen(figure);
  for (const leg of weaverLegs(figure.frame.height, figure.frame.hipY)) shells(figure, leg);
}
