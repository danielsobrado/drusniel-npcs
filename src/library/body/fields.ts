import { clamp, length, lerp, scale, sub, type Vec3 } from '../vec';

export type Field = (p: Vec3) => number;

export function ellipsoid(c: Vec3, r: Vec3): Field {
  return (p) => {
    const [x, y, z] = [p[0] - c[0], p[1] - c[1], p[2] - c[2]];
    const near = Math.hypot(x / r[0], y / r[1], z / r[2]);
    const slope = Math.hypot(x / (r[0] * r[0]), y / (r[1] * r[1]), z / (r[2] * r[2]));
    return slope < 1e-9 ? -Math.min(...r) : (near * (near - 1)) / slope;
  };
}

/** Both of a pair, one on each side. */
export const paired = (field: Field): Field => (p) => field([Math.abs(p[0]), p[1], p[2]]);

/** A rod that is thick `ra` at one end and `rb` at the other. */
export function rod(a: Vec3, b: Vec3, ra: number, rb: number): Field {
  const axis = sub(b, a);
  const span = axis[0] ** 2 + axis[1] ** 2 + axis[2] ** 2;
  return (p) => {
    const q = sub(p, a);
    const t = clamp((q[0] * axis[0] + q[1] * axis[1] + q[2] * axis[2]) / span);
    return length(sub(q, scale(axis, t))) - lerp(ra, rb, t);
  };
}

/** The nearer of two surfaces, melted into one another over `k`. */
export const join = (a: number, b: number, k: number): number => {
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
/** `a` with `b` taken out of it. */
export const carve = (a: number, b: number, k: number): number => -join(-a, b, k);
