import type { Field } from '../body/fields';
import type { Vec3 } from '../vec';

/** A shape as numbers, and the box it lies in: whoever is far from the box need not ask the shape. */
export interface Part {
  readonly egg: boolean;
  /** Nine of them: what they mean is for `layered` to know. */
  readonly shape: readonly number[];
  readonly box: readonly [low: number, high: number, back: number, front: number, inner: number, outer: number];
}

/** An ellipsoid on both sides, or in the middle where its x is 0. */
export function egg([cx, cy, cz]: Vec3, [rx, ry, rz]: Vec3): Part {
  return {
    egg: true,
    shape: [cx, cy, cz, 1 / (rx * rx), 1 / (ry * ry), 1 / (rz * rz), -Math.min(rx, ry, rz), 0, 0],
    box: [cy - ry, cy + ry, cz - rz, cz + rz, cx - rx, cx + rx]
  };
}

/** A rod on both sides, thick `ra` at one end and `rb` at the other. */
export function bone(a: Vec3, b: Vec3, ra: number, rb: number): Part {
  const [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const r = Math.max(ra, rb);
  const [low, high] = [a.map((v, i) => Math.min(v, b[i]!) - r), a.map((v, i) => Math.max(v, b[i]!) + r)] as [number[], number[]];
  return {
    egg: false,
    shape: [...a, dx, dy, dz, 1 / (dx * dx + dy * dy + dz * dz), ra, rb - ra],
    box: [low[1]!, high[1]!, low[2]!, high[2]!, low[0]!, high[0]!]
  };
}

/** A part laid on what is there, or taken out of it, melted in over `soft`. */
export interface Layer {
  readonly part: Part;
  readonly soft: number;
  readonly taken: boolean;
}

export const on = (part: Part, soft: number): Layer => ({ part, soft, taken: false });
export const off = (part: Part, soft: number): Layer => ({ part, soft, taken: true });

/** An ellipsoid's field falls short of the true distance, so its box counts a little less than it says. */
const TRUST = 0.6;
/** Numbers to a layer: soft, 1 or -1 if taken, 1 for an egg, box, shape. */
const STRIDE = 18;

/**
 * One layer after another on `first`. A head asks this a hundred thousand times, so the layers lie in one row of numbers and
 * are worked out here, without a call or a list for each. The sums are those of `join`, `carve` and `ellipsoid` in body/fields.ts.
 */
export function layered(first: Field, layers: readonly Layer[]): Field {
  const row = new Float64Array(layers.flatMap(({ part, soft, taken }) => [soft, taken ? -1 : 1, part.egg ? 1 : 0, ...part.box, ...part.shape]));
  const end = row.length;
  return (p) => {
    const px = p[0];
    const y = p[1];
    const z = p[2];
    const x = Math.abs(px);
    let d = first(p);
    for (let i = 0; i < end; i += STRIDE) {
      const soft = row[i]!;
      const sign = row[i + 1]!;
      const most = (soft + sign * d) / TRUST;
      if (row[i + 3]! - y > most || y - row[i + 4]! > most || row[i + 5]! - z > most || z - row[i + 6]! > most || row[i + 7]! - x > most || x - row[i + 8]! > most) continue;
      let e: number;
      const a = row[i + 9]!;
      const u = (a === 0 ? px : x) - a;
      const v = y - row[i + 10]!;
      const w = z - row[i + 11]!;
      if (row[i + 2] === 1) {
        const ax = row[i + 12]!;
        const ay = row[i + 13]!;
        const az = row[i + 14]!;
        const X = u * u * ax;
        const Y = v * v * ay;
        const Z = w * w * az;
        const slope = Math.sqrt(X * ax + Y * ay + Z * az);
        const near = Math.sqrt(X + Y + Z);
        e = slope < 1e-9 ? row[i + 15]! : (near * (near - 1)) / slope;
      } else {
        const dx = row[i + 12]!;
        const dy = row[i + 13]!;
        const dz = row[i + 14]!;
        const s = x - a;
        const t = Math.min(1, Math.max(0, (s * dx + v * dy + w * dz) * row[i + 15]!));
        const f = s - dx * t;
        const g = v - dy * t;
        const h = w - dz * t;
        e = Math.sqrt(f * f + g * g + h * h) - row[i + 16]! - row[i + 17]! * t;
      }
      const c = sign * d;
      const melt = Math.max(soft - Math.abs(c - e), 0);
      d = sign * (Math.min(c, e) - (melt * melt * 0.25) / soft);
    }
    return d;
  };
}
