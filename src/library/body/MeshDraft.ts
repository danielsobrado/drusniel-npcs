import { boneIndex } from '../rig/bones';
import { clamp, cross, dot, length, normalize, sub, type Vec3 } from '../vec';

/** What a surface is made of, and so which colour of the palette it takes. */
export const ZONE = {
  skin: 0, hair: 1, main: 2, second: 3, trim: 4, leather: 5, metal: 6, wood: 7,
  eye: 8, iris: 9, dark: 10, glow: 11, straw: 12, linen: 13,
  fur: 14, under: 15, scale: 16, membrane: 17, horn: 18
} as const;
export type Zone = keyof typeof ZONE;

/** Bones and their shares, at most four. */
export type Weights = readonly (readonly [bone: string, share: number])[];

export interface Vertex {
  readonly p: Vec3;
  readonly w: Weights;
  /** 1 open, 0 in the dark. */
  readonly shade?: number;
  /** Blood under the skin: lips, cheeks, tips of ears. On metal, 1 is rings and 0 plate. */
  readonly flush?: number;
  /** 1 at a hem or a rim, where things wear out and trimmings sit. On skin, a scar. On fur and scales, the colour of the belly. */
  readonly edge?: number;
}

export interface GridOptions {
  readonly zone: Zone;
  /** Columns and rows of quads. */
  readonly cols: number;
  readonly rows: number;
  /** The last column meets the first. */
  readonly closed?: boolean;
  /** A point inside, for surfaces whose winding is not obvious: they are turned to look away from it. */
  readonly inside?: Vec3;
}

/** A rectangle of surface in metres: what an exported texture is laid out from. */
export type Role = 'face' | 'lip' | 'mouth' | 'teeth' | 'tusk' | 'eye' | 'lid' | 'brow' | 'beard' | 'hair' | 'tied' | 'headwear' | 'hood' | 'body' | 'garment' | 'hand' | 'tool' | 'shield' | 'patch' | 'repair';

export interface Chart {
  readonly role?: Role;
  readonly portrait?: { readonly piece: number; readonly points: readonly number[] };
  readonly columns?: number;
  readonly start: number;
  readonly count: number;
  readonly width: number;
  readonly height: number;
}

const LEAST_SHARE = 0.004;

/** A mesh in the making: surfaces are grids of any fineness, so that every level of detail is built, not reduced. */
export class MeshDraft {
  public role: Role = 'body';
  public readonly position: number[] = [];
  public readonly normal: number[] = [];
  public readonly uv: number[] = [];
  public readonly skinIndex: number[] = [];
  public readonly skinWeight: number[] = [];
  /** zone, shade, flush, edge */
  public readonly traits: number[] = [];
  public readonly index: number[] = [];
  public readonly charts: Chart[] = [];

  public constructor(private readonly boneOf: (name: string) => number = boneIndex) {}

  public get vertices(): number {
    return this.position.length / 3;
  }

  /** A surface over `u` and `v` from 0 to 1. With `u` to the left of somebody who looks along `v` from outside, it looks outward. */
  public grid({ zone, cols, rows, closed = false, inside }: GridOptions, at: (u: number, v: number) => Vertex): void {
    const start = this.vertices;
    const wide = cols + 1;
    for (let row = 0; row <= rows; row += 1) {
      for (let col = 0; col <= cols; col += 1) {
        const { p, w, shade = 1, flush = 0, edge = 0 } = at(closed && col === cols ? 0 : col / cols, row / rows);
        this.position.push(p[0], p[1], p[2]);
        this.skin(w);
        this.traits.push(ZONE[zone], clamp(shade), clamp(flush), clamp(edge));
      }
    }
    const { width, height } = this.unwrap(start, cols, rows);
    this.charts.push({ role: this.role, columns: cols, start, count: wide * (rows + 1), width, height });
    this.faces(start, cols, rows, closed, inside);
  }

  private point(index: number): Vec3 {
    return [this.position[index * 3]!, this.position[index * 3 + 1]!, this.position[index * 3 + 2]!];
  }

  public skin(weights: Weights): void {
    // The four that count most. A share below one step of a byte would be lost in a file, and its sum with it.
    const all = weights.reduce((sum, [, share]) => sum + Math.max(0, share), 0) || 1;
    const kept = weights.filter(([, share]) => share / all > LEAST_SHARE).sort((a, b) => b[1] - a[1]).slice(0, 4);
    const total = kept.reduce((sum, [, share]) => sum + share, 0) || 1;
    for (let k = 0; k < 4; k += 1) {
      const entry = kept[k];
      this.skinIndex.push(entry ? this.boneOf(entry[0]) : 0);
      this.skinWeight.push(entry ? entry[1] / total : 0);
    }
  }

  /** Metres along both ways, measured where the surface is widest and longest. */
  private unwrap(start: number, cols: number, rows: number): { width: number; height: number } {
    const wide = cols + 1;
    let width = 0;
    for (let row = 0; row <= rows; row += 1) {
      let sum = 0;
      for (let col = 0; col < cols; col += 1) sum += length(sub(this.point(start + row * wide + col + 1), this.point(start + row * wide + col)));
      width = Math.max(width, sum);
    }
    const lengths = [0];
    for (let row = 1; row <= rows; row += 1) {
      let longest = 0;
      for (let col = 0; col <= cols; col += Math.max(1, cols >> 2)) longest = Math.max(longest, length(sub(this.point(start + row * wide + col), this.point(start + (row - 1) * wide + col))));
      lengths.push(lengths[row - 1]! + longest);
    }
    for (let row = 0; row <= rows; row += 1) for (let col = 0; col <= cols; col += 1) this.uv.push((col / cols) * width, lengths[row]!);
    return { width, height: lengths[rows]! };
  }

  private faces(start: number, cols: number, rows: number, closed: boolean, inside?: Vec3): void {
    const wide = cols + 1;
    const sums = new Float64Array(wide * (rows + 1) * 3);
    const triangles: number[] = [];
    let outward = 0;
    const face = (a: number, b: number, c: number): void => {
      const [pa, pb, pc] = [this.point(start + a), this.point(start + b), this.point(start + c)];
      const n = cross(sub(pb, pa), sub(pc, pa));
      if (length(n) < 1e-12) return;
      triangles.push(a, b, c);
      if (inside) outward += dot(n, sub(pa, inside));
      for (const i of [a, b, c]) for (let k = 0; k < 3; k += 1) sums[i * 3 + k]! += n[k]!;
    };
    for (let row = 0; row < rows; row += 1) {
      for (let col = 0; col < cols; col += 1) {
        const a = row * wide + col;
        face(a, a + 1, a + wide + 1);
        face(a, a + wide + 1, a + wide);
      }
    }
    const weld = (group: readonly number[]): void => {
      for (let k = 0; k < 3; k += 1) {
        const sum = group.reduce((total, i) => total + sums[i * 3 + k]!, 0);
        for (const i of group) sums[i * 3 + k] = sum;
      }
    };
    for (let row = 0; row <= rows; row += 1) {
      const ring = Array.from({ length: wide }, (_, col) => row * wide + col);
      if (closed) weld([ring[0]!, ring[cols]!]);
      if ((row === 0 || row === rows) && ring.every((i) => length(sub(this.point(start + i), this.point(start + ring[0]!))) < 1e-7)) weld(ring);
    }
    const turn = outward < 0 ? -1 : 1;
    for (let i = 0; i < sums.length; i += 3) {
      const n = normalize([sums[i]! * turn, sums[i + 1]! * turn, sums[i + 2]! * turn]);
      this.normal.push(n[0], n[1], n[2]);
    }
    for (let i = 0; i < triangles.length; i += 3) {
      const [a, b, c] = [triangles[i]! + start, triangles[i + 1]! + start, triangles[i + 2]! + start];
      this.index.push(a, turn > 0 ? b : c, turn > 0 ? c : b);
    }
  }
}

/** One slice of a tube: a rounded box about `c`, `front`, `back` and `side` metres deep. */
export interface Ring {
  readonly c: Vec3;
  readonly front: number;
  readonly back?: number;
  readonly side: number;
  /** 2 is an ellipse; more is squarer. */
  readonly square?: number;
  readonly w: Weights | ((angle: number) => Weights);
  readonly shade?: number;
  readonly flush?: number;
  readonly edge?: number | ((angle: number) => number);
}

/** How a tube ends. A lined end is a hem with darkness behind it. */
export type End = 'open' | 'round' | 'hem' | 'lined' | 'flat';

export interface TubeOptions {
  readonly zone: Zone;
  readonly cols: number;
  /** Rows of quads the rings are drawn with. */
  readonly rows: number;
  /** Which way angle 0 looks. */
  readonly facing: Vec3;
  /** `flat` closes an end like the head of a drum, a little domed. */
  readonly caps?: readonly [start: End, end: End];
  /** Pushes a point out, in metres, by its angle and place along the tube. */
  readonly swell?: (angle: number, v: number) => number;
  /** Has the last word on a point and its bones, as where a tube runs into another surface. */
  readonly join?: (p: Vec3, out: Vec3, w: Weights, v: number) => Pick<Vertex, 'p' | 'w'>;
}

const power = (value: number, square: number): number => Math.sign(value) * Math.abs(value) ** (2 / square);

/** Offset from the middle of a ring at an angle: 0 at the front, a quarter turn on at the side. */
export function ringPoint({ front, back = front, side, square = 2 }: Pick<Ring, 'front' | 'back' | 'side' | 'square'>, angle: number, swell = 0): [forward: number, sideways: number] {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  const depth = c >= 0 ? front : back;
  const [x, y] = [power(c, square) * depth, power(s, square) * side];
  const l = Math.hypot(x, y) || 1;
  return [x + (x / l) * swell, y + (y / l) * swell];
}

/** The angle at which a ring passes through a point, or through the one before it on the way out. */
export function ringAngle({ front, back = front, side, square = 2 }: Pick<Ring, 'front' | 'back' | 'side' | 'square'>, forward: number, sideways: number): number {
  const part = (value: number, size: number): number => Math.sign(value) * (Math.abs(value) / size) ** (square / 2);
  return Math.atan2(part(sideways, side), part(forward, forward >= 0 ? front : back));
}

const HEM = [[0.35, 1], [1, 0.9], [1, 0], [0.8, -3]] as const;
/** How far in, against its radius, a wide end is closed by a dark lining, so that nobody looks through a cuff. */
const LINED = 0.9;
const CAP = [0.35, 0.7, 0.92] as const;
/** How far in and, against the radius, how far out a flat end is. */
const FLAT = [[0.015, 0.012], [0.05, 0.02], [0.4, 0.045], [0.75, 0.06], [1, 0.065]] as const;

/** A tube through `at(v)`. A hem folds in on itself and so has thickness; a round end is closed. */
export function tube(draft: MeshDraft, { zone, cols, rows, facing, caps = ['open', 'open'], swell, join }: TubeOptions, at: (v: number) => Ring): void {
  const rings: { ring: Ring; v: number; shrink: number; push: number; shade: number }[] = [];
  const base = Array.from({ length: rows + 1 }, (_, row) => ({ ring: at(row / rows), v: row / rows, shrink: 0, push: 0, shade: 1 }));
  const end = (which: 0 | 1): typeof rings => {
    const kind = caps[which];
    const ring = at(which);
    const thin = Math.min(ring.front, ring.side);
    if (kind === 'hem' || kind === 'lined') {
      const thick = Math.min(0.007, thin * 0.12);
      const hem = HEM.map(([inward, out]) => ({ ring, v: which, shrink: thick * (inward * 1.2), push: thick * out, shade: out < 0 ? 0.25 : 0.8 }));
      return kind === 'hem' ? hem : [...hem, { ring, v: which, shrink: -0.9, push: -LINED * thin, shade: 0.12 }];
    }
    if (kind === 'flat') return FLAT.map(([inward, out]) => ({ ring, v: which, shrink: -inward, push: thin * out, shade: 1 }));
    if (kind === 'round') return [...CAP.map((share) => ({ ring, v: which, shrink: -(1 - Math.sqrt(1 - share * share)), push: thin * share, shade: 1 })), { ring, v: which, shrink: -1, push: thin, shade: 1 }];
    return [];
  };
  rings.push(...end(0).reverse().map((entry) => ({ ...entry, push: -entry.push })), ...base, ...end(1));
  const last = rings.length - 1;
  const axisAt = (i: number): Vec3 => {
    const a = (rings[Math.max(0, i - 1)] as (typeof rings)[number]).ring.c;
    const b = (rings[Math.min(last, i + 1)] as (typeof rings)[number]).ring.c;
    return length(sub(b, a)) > 1e-7 ? normalize(sub(b, a)) : normalize(sub(at(Math.min(1, (rings[i]?.v ?? 0) + 0.02)).c, at(Math.max(0, (rings[i]?.v ?? 0) - 0.02)).c));
  };
  const frames = rings.map((_, i) => {
    const axis = axisAt(i);
    const side = normalize(cross(axis, facing));
    return { axis, side, front: cross(side, axis) };
  });
  draft.grid({ zone, cols, rows: last, closed: true }, (u, row) => {
    const i = Math.round(row * last);
    const { ring, v, shrink, push, shade } = rings[i] as (typeof rings)[number];
    const { axis, side, front } = frames[i] as (typeof frames)[number];
    const angle = u * Math.PI * 2;
    const swollen = swell?.(angle, v) ?? 0;
    // A negative `shrink` is a share of the radius, for round ends.
    let [forward, sideways] = ringPoint(ring, angle, swollen - Math.max(0, shrink));
    if (shrink < 0) [forward, sideways] = [forward * (1 + shrink), sideways * (1 + shrink)];
    const p: Vec3 = [0, 1, 2].map((k) => ring.c[k]! + axis[k]! * push + front[k]! * forward + side[k]! * sideways) as unknown as Vec3;
    const w = typeof ring.w === 'function' ? ring.w(angle) : ring.w;
    return { ...(join ? join(p, normalize(sub(p, ring.c)), w, v) : { p, w }), shade: (ring.shade ?? 1) * shade, flush: ring.flush ?? 0, edge: typeof ring.edge === 'function' ? ring.edge(angle) : ring.edge ?? 0 };
  });
}

export interface SheetOptions {
  readonly zone: Zone;
  readonly cols: number;
  readonly rows: number;
}

/** A piece of cloth with two sides: `at` gives the outer one for `lift` 1 and the inner one for `lift` 0. */
export function sheet(draft: MeshDraft, { zone, cols, rows }: SheetOptions, at: (u: number, v: number, lift: number) => Vertex): void {
  const round = cols * 2 + 2;
  draft.grid({ zone, cols: round, rows: rows + 2, closed: true }, (u, v) => {
    const i = Math.round(u * round);
    const outer = i <= cols;
    const across = outer ? i / cols : 1 - (i - cols - 1) / cols;
    const row = Math.round(v * (rows + 2));
    const ends = row === 0 || row === rows + 2;
    const vertex = at(across, clamp((row - 1) / rows), ends ? 0.5 : outer ? 1 : 0);
    return outer ? vertex : { ...vertex, shade: (vertex.shade ?? 1) * 0.55 };
  });
}
