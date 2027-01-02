import { scalpGuides } from './guides';
import { beardLocks, lipLocks, scalpLocks } from './groom';
import art from '../../config/appearance.generated.json';
import type { HairStyle } from '../catalog';
import { add, along, clamp, lerp, normalize, scale, smooth, type Vec3 } from '../vec';
import { SIDES, signOf } from '../rig/Frame';
import type { Figure } from './Figure';
import { headDirection } from './buildHead';
import { headWeights } from './headWeights';
import { away, fall, lock, tangent, type LockShape } from './Lock';
import { beardMask, fromWhorl, scalpMask } from './hairline';

/** What a hat leaves of the hair: all, what hangs below the brim, or a rim round the face. */
export type HairRoom = 'free' | 'brim' | 'covered';

interface Style {
  /** Thickness of the hair on the head, in heads. */
  readonly thick: number;
  /** Waves in it, and how many go round the head. */
  readonly wave: number;
  readonly waves: number;
  /** Raises the hairline, for hair that is combed off the brow. */
  readonly brow?: number;
  /** Strands that hang: how many, how low their roots are and what they are like. */
  readonly locks?: { readonly count: number; readonly from: readonly [number, number]; readonly turn: readonly [number, number]; readonly shape: LockShape };
}

const STYLES: Readonly<Record<HairStyle, Style | null>> = {
  bald: null,
  cropped: { thick: 0.012, wave: 0.0015, waves: 40 },
  short: { thick: 0.042, wave: 0.008, waves: 19, locks: { count: 26, from: [0.16, 0.44], turn: [0.0, 2.7], shape: { length: 0.26, width: 0.05, thick: 0.017, gravity: 0.52, lift: 0.016 } } },
  swept: { thick: 0.056, wave: 0.011, waves: 15, brow: 0.012, locks: { count: 24, from: [0.1, 0.4], turn: [0.35, 3.05], shape: { length: 0.4, width: 0.058, thick: 0.022, gravity: 0.45, lift: 0.024, curl: 0.22 } } },
  bob: { thick: 0.056, wave: 0.009, waves: 18, locks: { count: 30, from: [0.12, 0.34], turn: [0.62, 3.1], shape: { length: 0.62, width: 0.086, thick: 0.022, gravity: 0.78, lift: 0.018, taper: 0.8 } } },
  long: { thick: 0.05, wave: 0.009, waves: 18, brow: 0.01, locks: { count: 32, from: [0.1, 0.36], turn: [0.72, 3.1], shape: { length: 1.12, width: 0.096, thick: 0.021, gravity: 0.82, lift: 0.014, curl: 0.18, taper: 0.94 } } },
  ponytail: { thick: 0.03, wave: 0.007, waves: 24, brow: 0.012 },
  braid: { thick: 0.032, wave: 0.007, waves: 24, brow: 0.01 },
  bun: { thick: 0.032, wave: 0.007, waves: 24, brow: 0.01 },
  mohawk: { thick: 0.007, wave: 0, waves: 0 },
  wild: { thick: 0.05, wave: 0.014, waves: 13, locks: { count: 34, from: [-0.02, 0.46], turn: [0.3, 3.1], shape: { length: 0.42, width: 0.05, thick: 0.026, gravity: 0.02, lift: 0.03, curl: 0.5 } } }
};

/**
 * Leaves out what a surface of hair has where none grows. It only hides under the skin there: a sharp nose comes through it,
 * and a jaw that opens leaves it behind. `grown` has the hair of every vertex from `start` on.
 */
function shear({ draft }: Figure, start: number, from: number, grown: readonly number[]): void {
  let write = from;
  for (let i = from; i < draft.index.length; i += 3) {
    const face = [draft.index[i]!, draft.index[i + 1]!, draft.index[i + 2]!];
    if (face.every((id) => grown[id - start]! <= 0)) continue;
    for (const id of face) draft.index[write++] = id;
  }
  draft.index.length = write;
}

/** The hair that lies on the head: its skin, moved out where hair grows and in where it does not. */
function cap(figure: Figure, { thick, wave, waves, brow = 0 }: Style, room: HairRoom): void {
  const { draft, head, dna } = figure;
  if (dna.appearance) brow += dna.appearance.age ** 2 * art.face.recession;
  const deep = room === 'free' ? thick * dna.hair.volume : Math.min(thick, room === 'brim' ? 0.02 : 0.012);
  const seed = dna.seed * 20;
  // A hairline that no hat hides needs points to run along.
  const hairline = !figure.near && !figure.far && room === 'free';
  const [start, faces, growth] = [draft.vertices, draft.index.length, [] as number[]];
  draft.grid({ zone: 'hair', cols: figure.count(waves > 0 && figure.near ? dna.appearance ? 64 : 74 : hairline ? 66 : 44, 11), rows: figure.count(hairline ? 38 : 28, 6), closed: true }, (u, v) => {
    // From below the nape in to the whorl, with columns gathered at the brow.
    const round = Math.PI * (0.62 * (u * 2 - 1) + 0.38 * (u * 2 - 1) ** 3);
    const direction = fromWhorl(round, lerp(2.5, figure.far ? 0 : 0.03, v));
    const p = head.cast(direction);
    const turn = Math.atan2(p[0], p[2]);
    // No hairline is drawn with a compass, nor with waves finer than its points.
    const grown = scalpMask(p, brow + (figure.far ? 0 : (figure.near ? 0.006 * Math.sin(turn * 29 + seed) : 0) + 0.008 * Math.sin(turn * (figure.near ? 11 : 5) - seed)));
    growth.push(grown);
    // Ridges run from the whorl and fade toward it, so that they do not pinch there.
    const crownFade = smooth(1, 0.8, v);
    const ridge = figure.far ? 0 : wave * 0.6 * Math.sin(round * waves + Math.sin(p[1] * 9 + seed) * 1.3) * crownFade;
    const lift = grown * (deep + (room === 'free' ? ridge : ridge * 0.25)) - (1 - grown) * 0.02;
    const topCalm = lerp(1, 0.78, smooth(0.36, 0.54, p[1]));
    return { p: head.world(along(p, direction, lift)), w: [['Head', 1]], shade: lerp(0.42, 0.94, smooth(0.18, 0.92, grown)) * topCalm * (1 - (ridge < 0 ? -ridge * 14 : 0)), edge: 0 };
  });
  shear(figure, start, faces, growth);
  if (dna.appearance?.revision===4 && !figure.far && room==="free" && waves>0) {
    const arc=STYLES[dna.hair.style]?.locks?.shape.length??.25;
    figure.finishGroom=()=>scalpGuides(figure,brow,deep,arc);
  }
  if (head.form && figure.near && room === 'free' && waves > 0) scalpLocks(figure,brow,deep);
}

const frameOffset = (i: number, width: number, h: number) => h * width * i * 0.14;

function locks(figure: Figure, { locks: set, brow = 0 }: Style, room: HairRoom): void {
  if (!set) return;
  const { head, dna } = figure;
  const stream = figure.random('locks');
  if (dna.appearance) brow += dna.appearance.age ** 2 * art.face.recession;
  const share = figure.near ? 1 : figure.far ? 0.3 : 0.8;
  const count = Math.round(set.count * share);
  const wide = figure.near ? 1 : figure.far ? 2.4 ** 0.8 : 1.6;
  for (let i = 0; i < count; i += 1) {
    const id = dna.appearance ? Math.min(set.count - 1, 2 * Math.floor(Math.floor(i/2) * set.count / count) + i%2) : i;
    const random = dna.appearance ? figure.random('guide.' + id) : stream;
    const sign = id % 2 === 0 ? 1 : -1;
    const turn = lerp(set.turn[0], set.turn[1], (id + 0.5) / (dna.appearance ? set.count : count)) * sign + random.around(0, 0.05);
    const low = room === 'brim' ? Math.min(set.from[0], 0.06) : lerp(set.from[0], set.from[1], random.next());
    const drawn = random.next();
    const p = head.cast(normalize([Math.sin(turn), low * 2.2, Math.cos(turn)]));
    if (scalpMask(p, brow) < 0.4) continue;
    const out = head.normal(p);
    const root = head.world(along(p, out, 0.018));
    const down = set.shape.gravity < 0.1
      ? normalize(add(out, [random.around(0, 0.3), random.around(0.25, 0.3), random.around(-0.25, 0.2)]))
      : normalize(add(tangent([Math.sin(turn) * 0.35, -1, -0.28 * (dna.hair.style === 'short' ? 0.2 : 1)], out), [out[0] * 0.12, out[1] * 0.12, out[2] * 0.12]));
    const shape = { ...set.shape, length: set.shape.length * lerp(0.82, 1.12, drawn) * (room === 'brim' ? 0.85 : 1), width: set.shape.width * wide * dna.hair.volume ** 0.5 };
    if (dna.appearance) {
      const flow = tangent([dna.appearance.bias * 0.48, -0.65, -0.65], out);
      const guide = normalize(add(down, scale(flow, 0.58)));
      const path = fall(figure, root, guide, { ...shape, curl: (shape.curl ?? 0.08) * (0.7 + drawn) }, drawn);
      lock(figure, path, { ...shape, width: shape.width * (0.86 + drawn * 0.28) }, away(figure, root));
      if (figure.near && room === 'free' && id % 9 === 2) {
        const tip = path.slice(Math.floor(path.length / 2)).map((q,i) => along(q, out, frameOffset(i, shape.width, figure.frame.headHeight)));
        lock(figure, tip, { ...shape, width: shape.width * 0.23, thick: shape.thick * 0.32, length: shape.length * 0.5, taper: 1 }, out);
      }
    } else lock(figure, fall(figure, root, down, shape, drawn), shape, away(figure, root));
  }
}

const TAIL: LockShape = { length: 1.15, width: 0.1, thick: 0.085, gravity: 0.74, strands: 5, lift: 0.032, taper: 0.92 };
const PLAIT: LockShape = { length: 1.35, width: 0.066, thick: 0.058, gravity: 0.6, plaits: 7, lift: 0.055, taper: 0.55 };

/** Hair that is tied: a tail, a plait, a bun or a crest. */
function tied(figure: Figure, style: HairStyle, room: HairRoom): void {
  const { head, draft } = figure;
  const knot = (p: Vec3, size: number): void => {
    const c = head.world(p);
    const r = size * head.frame.headHeight;
    draft.grid({ zone: 'hair', cols: figure.count(20, 6), rows: figure.count(12, 4), closed: true, inside: c }, (u, v) => {
      const [turn, rise] = [u * Math.PI * 2, (v - 0.5) * Math.PI];
      const coil = figure.far ? 1 : 1 + 0.07 * Math.sin(turn * 3 + v * 9);
      return { p: [c[0] + Math.sin(turn) * Math.cos(rise) * r * coil, c[1] + Math.sin(rise) * r * 0.86 * coil, c[2] + Math.cos(turn) * Math.cos(rise) * r * coil], w: [['Head', 1]], shade: 0.9 };
    });
  };
  const back = head.cast(normalize([0, room === 'free' ? 0.42 : -0.12, -1]));
  if (style === 'ponytail' || style === 'braid') {
    const root = head.world(along(back, [0, 0.1, -1], 0.01));
    const shape = style === 'braid' ? PLAIT : TAIL;
    knot(along(back, [0, 0, -1], 0.012), 0.075);
    if (figure.dna.appearance) draft.role = 'tied';
    lock(figure, fall(figure, root, [0, style === 'braid' ? -0.45 : -0.06, -1], shape, figure.dna.seed), shape, [0, 0, -1]);
    draft.role = 'hair';
  } else if (style === 'bun') knot(along(back, [0, 0.4, -1], 0.07), 0.155);
  else if (style === 'mohawk') {
    const random = figure.random('crest');
    const count = figure.count(15, 5);
    for (let i = 0; i < count; i += 1) {
      const share = i / (count - 1);
      const rise = lerp(0.95, -0.35, share);
      const direction = normalize([0, Math.cos((1 - rise) * 1.25), lerp(0.72, -1.05, share)]);
      const p = head.cast(direction);
      const shape: LockShape = { length: 0.27 * (0.7 + 0.5 * Math.sin(Math.PI * clamp(share * 0.8 + 0.2))) * lerp(0.9, 1.15, random.next()), width: 0.04, thick: 0.075 * (figure.near ? 1 : 1.7), gravity: 0.03, lift: 0.01, taper: 0.8 };
      lock(figure, fall(figure, head.world(along(p, direction, -0.01)), normalize(add(direction, [0, 0.25, -0.35])), shape, share), shape, [0, 0.2, 1]);
    }
  }
}

/** A beard that lies on the jaw as hair does on the scalp. */
function jawBeard(figure: Figure, thick: number, goatee = false, covered = false): void {
  const { draft, head } = figure;
  const seed = figure.dna.seed * 11;
  const [start, faces, growth] = [draft.vertices, draft.index.length, [] as number[]];
  draft.grid({ zone: 'hair', cols: figure.count(60, 12), rows: figure.count(26, 6), closed: false }, (u, v) => {
    const direction = headDirection(lerp(0.13, 0.87, u), lerp(0.03, 0.6, v));
    const p = head.cast(direction);
    // Above the mouth the moustache is all there is; blend softly around the lip corners.
    const lip = p[1] > head.marks.mouthY - (figure.far ? 0 : 0.006) ? smooth(0.08, 0.135, Math.abs(p[0])) : 1;
    // Under a coif it ends where the cloth begins, or it grows through.
    const hem = covered ? smooth(0.05, 0.12, p[2]) : 1;
    const grown = beardMask(p) * lip * hem * (goatee ? smooth(0.15, 0.09, Math.abs(p[0])) * smooth(-0.2, -0.27, p[1]) : 1);
    growth.push(grown);
    const low = smooth(-0.2, -0.44, p[1]);
    const ridge = figure.far ? 0 : thick * 0.16 * Math.sin(Math.atan2(p[0], p[2]) * 26 + Math.sin(p[1] * 16 + seed));
    const lift = grown * (thick * (0.6 + low * 0.6) + ridge) - (1 - grown) * 0.022;
    const way = normalize(add(direction, [0, -0.45 * low, 0]));
    return { p: head.world(along(p, way, lift)), w: headWeights(figure, p), shade: lerp(0.6, 1, grown) * (1 - (ridge < 0 ? 0.22 : 0)) };
  });
  shear(figure, start, faces, growth);
  if (head.form && figure.near) beardLocks(figure,thick,goatee);
}

function moustache(figure: Figure, thick: number): void {
  const { head } = figure;
  const { mouthY, mouthHalf } = head.marks;
  const tusked = !!head.form?.anatomy.tusk[0];
  for (const side of SIDES) {
    const sign = signOf(side);
    const path = [0, 0.25, 0.5, 0.75, 1].map((v) => {
      const x = lerp(0.004, mouthHalf * (tusked ? 0.48 : 1.14), v) * sign;
      const p = head.before(x, mouthY + 0.036 - v * v * (tusked ? 0.006 : 0.056));
      return head.world(along(p, head.normal(p), thick * lerp(0.58, 0.26, v)));
    });
    const hairs = head.form && figure.near;
    if (hairs) lipLocks(figure, sign, thick, mouthHalf * (tusked ? 0.48 : 1.1));
    // Close by this is only the body under the hairs.
    lock(figure, path, { length: 0.2, width: thick * (hairs ? 0.5 : 0.8), thick: thick * (hairs ? 0.55 : 0.82), gravity: 0, taper: 0.9 }, [0, 0.4, 1]);
  }
}

function hangingBeard(figure: Figure, braided: boolean): void {
  const { head } = figure;
  const chin = head.before(0, -0.4);
  if (braided) {
    for (const x of figure.dna.seed > 0.5 ? [-0.075, 0.075] : [0]) {
      const wide = x === 0 ? 1.35 : 1;
      const shape: LockShape = { length: 0.72, width: 0.056 * wide, thick: 0.05 * wide, gravity: 0.7, plaits: 4, lift: 0.055, taper: 0.4 };
      const root = head.world([x, -0.43, chin[2] - 0.02]);
      lock(figure, fall(figure, root, [x, -0.6, 0.6], shape, 0.3), shape, [0, 0, 1], 'Jaw');
    }
    return;
  }
  for (let i = 0, count = figure.near ? 23 : figure.count(9, 3); i < count; i += 1) {
    const across = (i / (count - 1)) * 2 - 1;
    const shape: LockShape = { length: 0.8 * (1 - across * across * 0.4), width: 0.066 * (figure.near ? 0.52 : 1.6), thick: figure.near ? 0.026 : 0.045, gravity: 0.7, lift: 0.04 + 0.02 * (1 - Math.abs(across)), curl: 0.1, taper: 0.85 };
    const root = head.world([across * 0.15, -0.38 + Math.abs(across) * 0.06, chin[2] - 0.045 - Math.abs(across) * 0.1 - (figure.near ? 0.022 * (i % 3) : 0)]);
    lock(figure, fall(figure, root, [across * 0.2, -0.7, 0.55], shape, i / count), shape, [0, 0, 1], 'Jaw');
  }
}

export function buildHair(figure: Figure, room: HairRoom): void {
  const { style, beard } = figure.dna.hair;
  const look = STYLES[style];
  if (look) {
    cap(figure, look, room);
    if (room !== 'covered') {
      if (room === 'free' || look.locks?.shape.length! > 0.5) locks(figure, look, room);
      if (room === 'free' || style !== 'mohawk') tied(figure, style, room);
    }
  }
  figure.draft.role = 'beard';
  if (beard === 'none' || beard === 'stubble') return;
  if (beard !== 'moustache') jawBeard(figure, { short: 0.032, goatee: 0.05, full: 0.075, long: 0.06, braided: 0.06 }[beard], beard === 'goatee', room === 'covered');
  if (beard !== 'goatee' || figure.near) moustache(figure, beard === 'short' ? 0.022 : 0.032);
  if (beard === 'long' || beard === 'braided') hangingBeard(figure, beard === 'braided');
}
