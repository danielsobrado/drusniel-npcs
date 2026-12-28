import { carve, join, type Field } from '../body/fields';
import type { Vec3 } from '../vec';

/** A shape and the box it lies in, by height and depth: whoever is far from the box need not ask the shape. */
export interface Part {
  readonly field: Field;
  readonly box: readonly [low: number, high: number, back: number, front: number];
}

/** An ellipsoid on both sides, or in the middle where its x is 0. The shapes of body/fields.ts, without a list for every step. */
export function egg([cx, cy, cz]: Vec3, [rx, ry, rz]: Vec3): Part {
  const [ax, ay, az] = [1 / (rx * rx), 1 / (ry * ry), 1 / (rz * rz)];
  const least = -Math.min(rx, ry, rz);
  return { box: [cy - ry, cy + ry, cz - rz, cz + rz], field: (p) => {
    const x = (cx === 0 ? p[0] : Math.abs(p[0])) - cx;
    const y = p[1] - cy;
    const z = p[2] - cz;
    const X = x * x * ax;
    const Y = y * y * ay;
    const Z = z * z * az;
    const slope = Math.sqrt(X * ax + Y * ay + Z * az);
    if (slope < 1e-9) return least;
    const near = Math.sqrt(X + Y + Z);
    return (near * (near - 1)) / slope;
  } };
}

/** A rod on both sides, thick `ra` at one end and `rb` at the other. */
export function bone(a: Vec3, b: Vec3, ra: number, rb: number): Part {
  const [ax, ay, az] = a;
  const [dx, dy, dz] = [b[0] - ax, b[1] - ay, b[2] - az];
  const span = 1 / (dx * dx + dy * dy + dz * dz);
  const r = Math.max(ra, rb);
  return { box: [Math.min(ay, b[1]) - r, Math.max(ay, b[1]) + r, Math.min(az, b[2]) - r, Math.max(az, b[2]) + r], field: (p) => {
    const x = Math.abs(p[0]) - ax;
    const y = p[1] - ay;
    const z = p[2] - az;
    const t = Math.min(1, Math.max(0, (x * dx + y * dy + z * dz) * span));
    const u = x - dx * t;
    const v = y - dy * t;
    const w = z - dz * t;
    return Math.sqrt(u * u + v * v + w * w) - ra - (rb - ra) * t;
  } };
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

export const layered = (first: Field, layers: readonly Layer[]): Field => (p) => {
  let d = first(p);
  const y = p[1];
  const z = p[2];
  for (let i = 0; i < layers.length; i += 1) {
    const { part: { field, box }, soft, taken } = layers[i]!;
    const gap = Math.max(box[0] - y, y - box[1], box[2] - z, z - box[3]) * TRUST;
    if (gap > soft + (taken ? -d : d)) continue;
    d = taken ? carve(d, field(p), soft) : join(d, field(p), soft);
  }
  return d;
};
