import portrait from '../../config/portrait.generated.json';
import type { NpcLevel } from '../rig/bones';
import { add, lerp, mix3, normalize, profile, scale, smooth, sub, type Vec3 } from '../vec';
import { Arch } from './Arch';
import { LIDS } from './Anatomy';
import type { FaceForm } from './FaceForm';
import { lipJaw, skinJaw, type LipPlace } from './moves';
import { Net } from './Net';

/** Quads from the line of the nose to the nape. */
const HALF = 34;
const COLUMN_SCALE = 1/HALF;
const ROWS = 58;
const CROWN = ROWS;
/** Rows of the neck, below the first that is cast. */
const NECK = 8;
/** The row where the forehead turns into the top of the head. */
const TOP = 45;
/** How often points are evened out. */
const ROUNDS = 14;
interface Block { readonly c0: number; readonly c1: number; readonly r0: number; readonly r1: number }
/** Cells of the grid that rings take the place of, on the side of positive x. The mouth reaches as far the other way. */
const EYE: Block = { c0: 3, c1: 13, r0: 32, r1: 40 };
const NOSTRIL: Block = { c0: 1, c1: 5, r0: 22, r1: 26 };
const MOUTH: Block = { c0: -9, c1: 9, r0: 13, r1: 21 };

/** Rings from the fixed socket to the rim, then the two rows behind the rim. */
export interface LidRings {
  readonly skin: readonly (readonly number[])[];
  readonly lining: readonly (readonly number[])[];
}

export interface HeadNet {
  readonly lids: readonly LidRings[];
  readonly net: Net;
  /** Triangles that lie on the skin; the ones after them line the openings. */
  readonly skin: number;
  readonly linings: number[][][];
  /** How much of each point goes with the jaw, 0 to 1. */
  readonly jaw: readonly number[];
}

interface Ray { readonly from: Vec3; readonly to: Vec3 }

/** The first guess of where a column and a row lie: eyes, nostrils and mouth have theirs. */
function guess({ anatomy, globe }: FaceForm): (c: number, r: number) => Ray {
  const { nose: { wing: [wing, round], tip }, mouth, eye } = anatomy;
  const inner = globe[0] - eye.long;
  const outer = globe[0] + eye.long;
  const x = profile([[0, 0], [1, wing * 0.2], [3, Math.max(inner * 0.72, wing * 0.75)], [5, wing + round * 1.25], [9, mouth.half * 1.32], [13, outer * 1.13]]);
  const wide = Math.asin(Math.min(0.95, (outer * 1.13) / 0.35));
  const turn = (c: number): number => {
    const a = Math.abs(c);
    return Math.sign(c) * (a <= 13 ? Math.asin(Math.min(0.95, x(a)[0]! / 0.35)) : lerp(wide, Math.PI, ((a - 13) / (HALF - 13)) ** 0.92));
  };
  const [my, mz] = mouth.at;
  // As low as anything of the nose hangs.
  const base = tip[0] - Math.max(anatomy.nose.ball * 1.1, 0.012 + round * 0.84);
  /** How high a row is, against how far before the middle of the head. */
  const rise = profile([
    [NECK, (anatomy.jaw.chin[1] - 0.1) / 0.38], [11, anatomy.jaw.chin[1] / 0.38], [MOUTH.r0, (my - mouth.lower * 2) / mz], [MOUTH.r1, Math.min(my + mouth.upper * 2.2, base - 0.022) / mz],
    [NOSTRIL.r0, (base - 0.012) / mz], [NOSTRIL.r1, (tip[0] * 0.85) / 0.38], [EYE.r0, (globe[1] - eye.radius * 1.35) / 0.38], [EYE.r1, (globe[1] + eye.radius * 1.35) / 0.38], [TOP, 0.165 / 0.38]
  ]);
  const lift = (r: number): number => (r <= TOP ? Math.atan(rise(r)[0]!) : lerp(Math.atan(0.165 / 0.38), Math.PI / 2, (r - TOP) / (ROWS - TOP)));
  return (c, r) => {
    const [t, l] = [turn(c), lift(r)];
    // Below the eyes the sides are seen level: from the middle of the head, a neck hides the jaw.
    const level = smooth(13, 20, Math.abs(c)) * smooth(TOP, 36, r);
    return { from: [0, level * Math.tan(l) * 0.38, 0], to: normalize([Math.sin(t), Math.tan(l) * (1 - level), Math.cos(t)]) };
  };
}

/** Corners of a block's rim, from the middle of its far side over the top, back under it: counter-clockwise from before for positive x. */
function rim({ c0, c1, r0, r1 }: Block): (readonly [number, number])[] {
  const middle = (r0 + r1) / 2;
  const path: [number, number][] = [];
  for (let r = middle; r < r1; r += 1) path.push([c1, r]);
  for (let c = c1; c > c0; c -= 1) path.push([c, r1]);
  for (let r = r1; r > r0; r -= 1) path.push([c0, r]);
  for (let c = c0; c < c1; c += 1) path.push([c, r0]);
  for (let r = r0; r < middle; r += 1) path.push([c1, r]);
  return path;
}

interface Loop {
  /** Free rings between the ring before and this one. */
  readonly between: number;
  /** `turn` runs from 0 to 1 round the opening, `at` is where the ring before has this point. */
  readonly at: (turn: number, before: Vec3) => Vec3;
  /** How the free rings find the skin. The nearest, unless said. */
  readonly find?: (p: Vec3) => Vec3;
  /** Where the ring stays put. Everywhere, unless said. */
  readonly held?: (turn: number) => boolean;
}

export function buildHeadNet(form: FaceForm, level: NpcLevel = 'near'): HeadNet {
  const grid = level === 'near' ? undefined : portrait[level];
  const x = (c: number) => grid ? Math.sign(c) * grid.columns[Math.abs(c)]! : c;
  const y = (r: number) => grid ? grid.rows[r]! : r;
  const map = (block: Block): Block => grid ? {
    c0: Math.sign(block.c0) * grid.columns.indexOf(Math.abs(block.c0)), c1: grid.columns.indexOf(block.c1),
    r0: grid.rows.indexOf(block.r0), r1: grid.rows.indexOf(block.r1)
  } : block;
  return layout(form, level, x, y, map(EYE), map(MOUTH), map(NOSTRIL),
    grid ? grid.columns.length - 1 : HALF, grid ? grid.rows.length - 1 : ROWS, grid?.rows.indexOf(NECK) ?? NECK);
}

function layout(form: FaceForm, level: NpcLevel, column: (c: number) => number, row: (r: number) => number,
  EYE: Block, MOUTH: Block, NOSTRIL: Block, HALF: number, ROWS: number, NECK: number): HeadNet {
  const net = new Net();
  const settle = (p: Vec3): Vec3 => form.settle(p, 1);
  const ray = guess(form);
  const direction = (c: number, r: number) => ray(column(c), row(r));
  const near = level === 'near', far = level === 'far';
  const look = (c: number, r: number): Vec3 => { const { from, to } = direction(c, r); return form.cast(to, from); };
  const grid = new Map<number, number>();
  const wrap = (c: number): number => (c > HALF ? c - 2 * HALF : c <= -HALF ? c + 2 * HALF : c);
  const key = (c: number, r: number): number => r * 1000 + wrap(c) + 500;
  const blocks: Block[] = [MOUTH, ...(near ? [EYE, NOSTRIL] : [EYE]).flatMap((block) => [block, { ...block, c0: -block.c1, c1: -block.c0 }])];
  const within = (c: number, r: number, edge: number): boolean => blocks.some(({ c0, c1, r0, r1 }) => c > c0 - edge && c < c1 && r > r0 - edge && r < r1);
  const [neckWide, neckDeep] = form.anatomy.neck;
  const jawline = new Map<number, Vec3>();
  for (let c = 0; c <= HALF; c += 1) jawline.set(c, look(c, NECK));
  const top = net.point(form.cast([0, 1, 0]));
  // One side is looked for, the other is its mirror image.
  for (let r = 0; r < ROWS; r += 1) for (let c = 0; c <= HALF; c += 1) {
    if (within(c, r, 0)) continue;
    const turn = Math.atan2(direction(c, NECK).to[0], direction(c, NECK).to[2]);
    const low: Vec3 = [Math.sin(turn) * neckWide, -0.86, Math.cos(turn) * neckDeep - 0.115];
    // Keep the collar ring in angular order. Projecting it onto the throat can reverse adjacent points.
    const p = r === 0 ? low : r >= NECK ? look(c, r) : form.settle(mix3(low, jawline.get(c)!, r / NECK), 5);
    const held = r === 0;
    const here = net.point(p, held);
    grid.set(key(c, r), here);
    if (c > 0 && c < HALF) grid.set(key(-c, r), net.point(p, held));
    net.pair(here, grid.get(key(-c, r))!);
  }
  // The anatomical rays can double back around a wide nose. Accumulate unsigned arc lengths.
  const collar = [0];
  let previous = 0;
  for (let c=1; c<=HALF; c++) {
    const {to} = direction(c,NECK);
    const angle = Math.atan2(to[0],to[2]);
    collar.push(collar[c-1]! + Math.max(1e-5,Math.abs(angle-previous)));
    previous = angle;
  }
  for (let r = 0; r < ROWS; r++) for (let c = -HALF+1; c <= HALF; c++) {
    const i = grid.get(key(c,r));
    if (i === undefined) continue;
    const u = column(c)*COLUMN_SCALE;
    net.layout[i] = { u, v: row(r)*COLUMN_SCALE, period: 2, island: 0 };
    if (r <= NECK) net.collar[i] = Math.sign(c)*collar[Math.abs(c)]!/collar[HALF]!;
    if (row(r) >= TOP) {
      const angle = u*Math.PI;
      const radius = (CROWN-row(r))*COLUMN_SCALE;
      net.reverse[i] = [radius*Math.sin(angle),radius*Math.cos(angle)];
    }
  }
  net.reverse[top] = [0,0];
  net.layout[top] = { u: 0, v: -1, period: 2, island: 0 };
  const tip = near ? NOSTRIL.r1 + 1 : level === 'middle' ? portrait.middle.rows.indexOf(27) : portrait.far.rows.indexOf(27);
  // The tip of the nose has a point of its own and a ring about it, or evening out would cut it off.
  const { tip: [ty, tz], ball } = form.anatomy.nose;
  net.hold(grid.get(key(0, tip))!, form.before(0, ty));
  if (near) for (const c of [-1, 0, 1]) for (const r of [-1, 0, 1]) {
    if (c === 0 && r === 0) continue;
    const [side, up] = normalize([c, r, 0]);
    net.hold(grid.get(key(c, tip + r))!, form.settle([side * ball * 0.68, ty + up * ball * 0.62, tz - ball * 0.3]));
  }
  const id = (c: number, r: number): number => (r === ROWS ? top : grid.get(key(c, r))!);
  for (let r = 0; r < ROWS; r += 1) for (let c = -HALF + 1; c <= HALF; c += 1) {
    if (within(c, r, 1)) continue;
    if (r === ROWS - 1) {
      net.triangle(id(c, r), id(c + 1, r), top);
      net.link(id(c, r), id(c + 1, r));
      net.link(id(c, r), top);
    } else net.quad(id(c, r), id(c + 1, r), id(c + 1, r + 1), id(c, r + 1));
  }

  const lids: LidRings[] = [];
  const lining: (() => void)[] = [];
  const linings: number[][][] = [];
  /** Points of the lips' seam and behind it, which lie in one place while the mouth is closed. */
  const follows = new Map<number, number>();
  /** Points of the lips: which one's, and how far toward the corner. */
  const places = new Map<number, LipPlace>();
  /**
   * Rings from the rim of a block to its opening, and `inside` rings that line it and are not on the skin. An opening of
   * one side is made on both; one in the middle is its own mirror image.
   */
  const opening = (block: Block, middle: boolean, loops: readonly Loop[], inside: readonly ((turn: number, before: Vec3) => Vec3)[], lips?: (turn: number) => LipPlace): void => {
    const path = rim(block);
    const count = path.length;
    /** What lies across from a point: on the other ring, or farther round the same. */
    const across = (i: number): number => (middle ? (count + count / 2 - i) % count : i);
    let ring = path.map(([c, r]) => id(c, r));
    let other = middle ? ring : path.map(([c, r]) => id(-c, r));
    const eye = block === EYE ? [{ skin: [ring], lining: [] as number[][] }, { skin: [other], lining: [] as number[][] }] : null;
    if (eye) lids.push(...eye);
    const outer = ring.map(i => net.layout[i]!);
    const midU = (outer[0]!.u + outer[count/2]!.u)/2;
    const midV = outer[0]!.v;
    const layers = loops.reduce((n, loop) => n + loop.between + 1, inside.length);
    let layer = 0;
    let liningRing = false;
    const stitch = (next: number[], twin: number[]): void => {
      for (let i = 0; i < count; i += 1) {
        const j = (i + 1) % count;
        net.quad(ring[i]!, ring[j]!, next[j]!, next[i]!);
        if (!middle) net.quad(other[j]!, other[i]!, twin[i]!, twin[j]!);
      }
      [ring, other] = [next, twin];
      if (eye) {
        const row = liningRing ? 'lining' : 'skin';
        eye[0]![row].push(ring);
        eye[1]![row].push(other);
      }
    };
    /** Puts a ring down by the side that leads, and its mirror image. */
    const lay = (at: (i: number) => Vec3, held: (i: number) => boolean): void => {
      const leads = (i: number): boolean => !middle || i <= count / 4 || i >= count * 0.75;
      const points = path.map((_, i) => (leads(i) ? at(i) : ([0, 0, 0] as Vec3)));
      const next = points.map((p, i) => net.point(p, held(i)));
      const twin = middle ? next : points.map((p, i) => net.point(p, held(i)));
      next.forEach((here, i) => { if (leads(i)) net.pair(here, twin[across(i)]!); });
      const shrink = 1 - (++layer)/(layers+1);
      outer.forEach(({ u, v }, i) => {
        const x = lerp(midU,u,shrink);
        const y = lerp(midV,v,shrink);
        net.layout[next[i]!] = { u:x, v:y, period:2, island:0 };
        if (!middle) net.layout[twin[i]!] = { u:-x, v:y, period:2, island:0 };
      });
      stitch(next, twin);
    };
    /** Which lip a point belongs to is known by its place in the ring, not by its height: a bite lifts the lower one. */
    const seams = (): void => { if (lips) ring.forEach((point, i) => { const { s, top } = lips(i / count); follows.set(point, lipJaw(Math.abs(s), top)); }); };
    const sides = (): void => { if (lips) ring.forEach((point, i) => places.set(point, lips(i / count))); };
    for (const { between, at, find = settle, held = () => true } of loops) {
      const from = ring.map((i) => net.points[i]!);
      const goal = from.map((p, i) => at(i / count, p));
      for (let step = 1; step <= between; step += 1) {
        lay((i) => find(mix3(from[i]!, goal[i]!, step / (between + 1))), () => false);
        sides();
      }
      lay((i) => goal[i]!, (i) => held(i / count));
      sides();
    }
    const seam = [ring, other] as const;
    seams();
    // Lined only once the skin lies still.
    lining.push(() => {
      liningRing = true;
      [ring, other] = seam;
      const front = [ring], twin = [other];
      linings.push(front);
      if (!middle) linings.push(twin);
      for (const at of inside) {
        const before = ring.map((i) => net.points[i]!);
        lay((i) => at(i / count, before[i]!), () => true);
        front.push(ring);
        if (!middle) twin.push(other);
        seams();
      }
    });
  };

  const edge = lidEdge(form);
  opening(EYE, false, [{ at: turn => edge(turn, 1.004), between: near ? 5 : far ? 0 : 1 }], eyeLining(form).slice(0, near ? 2 : 1));
  if (near) {
    const { loops, inside } = nostril(form);
    opening(NOSTRIL, false, loops, inside);
  }
  const lipLoops = mouthLoops(form);
  const lips = near ? lipLoops : lipLoops.slice(far ? 1 : 0).map(loop => ({ ...loop, between: 0 }));
  const liningRows = near ? mouthLining(form) : [(_turn: number, p: Vec3): Vec3 => [p[0], p[1], p[2] - 0.04], (): Vec3 => [0, form.anatomy.mouth.at[0], 0.1]];
  opening(MOUTH, true, lips, liningRows, lipPlace);

  // The slope of the skin costs four looks at the form and hardly changes from one round to the next.
  const slopes: Vec3[] = [];
  const rounds = level === 'near' ? ROUNDS : portrait[level].relaxation;
  net.relax(rounds, (p, i, round) => {
    if (round % 3 === 0 || round === rounds - 1) slopes[i] = form.normal(p);
    return form.slide(p, slopes[i]!);
  });
  net.close(true);
  if (near) net.unfold(slopes, p => form.normal(p), settle);
  const skin = net.triangles.length;
  lining.forEach((line) => line());
  net.close();
  return { net, skin, lids, linings, jaw: net.points.map((p, i) => follows.get(i) ?? skinJaw(form.anatomy, p, places.get(i))) };
}

/** The slit between the lids. 0 is its outer corner; it runs over the top to the inner one and back below. */
function lidEdge({ anatomy: { eye: { radius: r, long, open, tilt } }, globe }: FaceForm): (turn: number, out: number) => Vec3 {
  return (turn, out) => {
    const upper = turn <= 0.5;
    const s = Math.cos(turn * Math.PI * 2);
    // The upper lid is highest toward the nose, the lower lowest away from it.
    // Rest with the upper lid naturally draping the top of the iris and the lower meeting its edge.
    const skew = upper ? s + 0.22 * (1 - s * s) : s - 0.24 * (1 - s * s);
    const arc = Math.max(0, 1 - Math.abs(skew) ** 2.15) ** 0.85;
    const y = (upper ? open * LIDS[0] : -open * LIDS[1]) * arc + tilt * s;
    const x = long * s;
    const depth = Math.sqrt(Math.max(0.05, 1 - (x / (r * 1.38)) ** 2 - (y / (r * 1.16)) ** 2));
    return add(globe, [x, y, r * 1.13 * depth * out]);
  };
}

/** The lids are as thick as they stand off the ball, and go on behind what can be seen. */
function eyeLining(form: FaceForm): ((turn: number, before: Vec3) => Vec3)[] {
  const { globe, anatomy: { eye: { radius: r } } } = form;
  const onto = (p: Vec3, reach: number): Vec3 => add(globe, scale(normalize(sub(p, globe)), r * reach));
  return [
    (_, p) => mix3(p, onto(p, 1.01), 0.75),
    (_, p) => { const q = onto(p, 1); return [globe[0] + (q[0] - globe[0]) * 1.12, globe[1] + (q[1] - globe[1]) * 1.3, q[2] - r * 0.3]; }
  ];
}

function nostril(form: FaceForm): { loops: Loop[]; inside: ((turn: number, before: Vec3) => Vec3)[] } {
  const { nose: { tip: [ty, tz], ball, wing: [wx, wr] }, mouth: { at: [lipY, lip] } } = form.anatomy;
  /** The underside of the nose, met from below. */
  const under = (x: number, z: number): Vec3 => {
    // From the open air between the nose and the lip.
    let y = ty - ball * 1.2;
    while (form.field([x, y, z]) < 0.003 && y > lipY) y -= 0.005;
    if (y <= lipY) y = ty - ball * 1.2;
    for (let i = 0; i < 40 && y < ty; i += 1) {
      const d = form.field([x, y, z]);
      if (d < 0.0004) break;
      y += d * 0.8;
    }
    return [x, y, z];
  };
  const middle = under(wx * 0.62, lerp(lip, tz - ball * 0.6, 0.42));
  // Long from the tip back to the wing, and wider there.
  const oval = (turn: number): Vec3 => {
    const a = turn * Math.PI * 2;
    const [side, ahead] = [Math.cos(a) * wr * 0.42, Math.sin(a)];
    return under(middle[0] + side * (1 - ahead * 0.2) - ahead * wr * 0.22, middle[2] + ahead * wr * 0.52);
  };
  const deep: Vec3 = add(middle, [-0.004, 0.026, -0.004]);
  return {
    loops: [{ between: 1, at: oval }],
    inside: [(_, p) => add(mix3(p, middle, 0.14), [0, 0.009, 0]), (_, p) => mix3(p, deep, 0.6), () => deep]
  };
}

/** Where a turn round the mouth is: from one corner (1) over the upper lip to the other (-1), and back under it. */
function lipPlace(turn: number): LipPlace {
  const even = 1 - 4 * Math.min(turn, 1 - turn);
  // Not so crowded at the corners as a circle would be.
  return { s: lerp(Math.cos(turn * Math.PI * 2), even, 0.55), top: turn <= 0.5 };
}

/** The wet side of the lips, the pocket before the gums, the roof and the floor, and the throat. */
function mouthLining(form: FaceForm): ((turn: number, before: Vec3) => Vec3)[] {
  const arches = [new Arch(form, true), new Arch(form, false)] as const;
  const [my] = form.anatomy.mouth.at;
  const wall = (turn: number, off: number, up: number): Vec3 => {
    const { s, top } = lipPlace(turn);
    const [x, z] = arches[top ? 1 : 0].wall(s, off);
    return [x, my + (top ? up : -up) * (1 - 0.6 * Math.abs(s) ** 6), z];
  };
  const rolled = (turn: number, p: Vec3, back: number, up: number): Vec3 => {
    const { s, top } = lipPlace(turn);
    return [p[0], p[1] + (top ? up : -up) * (1 - s ** 4), p[2] - back];
  };
  return [
    (turn, p) => rolled(turn, p, 0.008, 0.002),
    (turn, p) => rolled(turn, p, 0.007, 0.012),
    (turn, p) => mix3(p, wall(turn, 0.021, 0.075), 0.5),
    (turn) => wall(turn, 0.022, 0.092),
    (turn) => wall(turn, -0.012, 0.1),
    (turn) => { const [x, y, z] = wall(turn, -0.04, 0.085); return [x * 0.8, y, lerp(z, 0.1, 0.45)]; },
    (turn) => { const [x, y] = wall(turn, -0.05, 0.05); return [x * 0.5, y, 0.07]; },
    () => [0, my, 0.03]
  ];
}

function mouthLoops(form: FaceForm): Loop[] {
  const { upper, lower, bite, half } = form.anatomy.mouth;
  // Under a bite the lips meet on the upper one, behind the ledge of the lower.
  const over = smooth(0, 0.03, bite);
  const lips = (turn: number, share: number): Vec3 => {
    const { s, top } = lipPlace(turn);
    const a = Math.abs(s);
    const slit = form.slit(a);
    const bow = 1 + 0.1 * Math.exp(-(((a - 0.2) / 0.13) ** 2)) - 0.14 * Math.exp(-((a / 0.09) ** 2));
    const full = top ? upper * bow * (1 - a ** 2.4) ** 0.8 + 0.005 : -lower * (1 - a ** 2.2) ** 0.7 - 0.005;
    const y = slit[1] + full * share;
    return form.settle(form.before(s * form.anatomy.mouth.half * (1 + 0.1 * a ** 6), y), 1);
  };
  return [
    { between: 3, at: (turn) => lips(turn, 1.08), held: (turn) => Math.abs(lipPlace(turn).s) < 0.8 },
    { between: 3, find: ([x, y]) => form.before(x, y), at: (turn) => {
      const { s } = lipPlace(turn);
      const [, y, z] = form.slit(Math.abs(s));
      const crease = Math.min(0.007, upper * 0.2) * (1 - s * s);
      const skin = form.before(s * half, y + over * upper * 0.25);
      return [skin[0], skin[1], lerp(skin[2] - crease, Math.min(skin[2], z + upper * 0.3), over * (1 - Math.abs(s) ** 6))];
    } }
  ];
}
