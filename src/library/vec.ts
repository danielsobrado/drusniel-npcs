export type Vec3 = readonly [number, number, number];
export type Quat = readonly [number, number, number, number];

export const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
/** a + b * k */
export const along = (a: Vec3, b: Vec3, k: number): Vec3 => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
export const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const length = (a: Vec3): number => Math.hypot(a[0], a[1], a[2]);
export const normalize = (a: Vec3): Vec3 => {
  const l = length(a);
  return l > 1e-9 ? scale(a, 1 / l) : [0, 1, 0];
};
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
export const mix3 = (a: Vec3, b: Vec3, t: number): Vec3 => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
export const clamp = (v: number, low = 0, high = 1): number => Math.min(high, Math.max(low, v));
export const smooth = (low: number, high: number, v: number): number => {
  const t = clamp((v - low) / (high - low));
  return t * t * (3 - 2 * t);
};

export const IDENTITY: Quat = [0, 0, 0, 1];

export const axisAngle = (axis: Vec3, angle: number): Quat => {
  const s = Math.sin(angle / 2);
  return [axis[0] * s, axis[1] * s, axis[2] * s, Math.cos(angle / 2)];
};

/** Turns by `b` first, then by `a`. */
export const multiply = (a: Quat, b: Quat): Quat => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]
];

export const conjugate = (q: Quat): Quat => [-q[0], -q[1], -q[2], q[3]];

export const rotate = (q: Quat, v: Vec3): Vec3 => {
  const u: Vec3 = [q[0], q[1], q[2]];
  const t = scale(cross(u, v), 2);
  return add(along(v, t, q[3]), cross(u, t));
};

/** The turn whose columns are three unit vectors at right angles. */
export function fromBasis(x: Vec3, y: Vec3, z: Vec3): Quat {
  const trace = x[0] + y[1] + z[2];
  if (trace > 0) {
    const s = Math.sqrt(trace + 1) * 2;
    return [(y[2] - z[1]) / s, (z[0] - x[2]) / s, (x[1] - y[0]) / s, s / 4];
  }
  if (x[0] > y[1] && x[0] > z[2]) {
    const s = Math.sqrt(1 + x[0] - y[1] - z[2]) * 2;
    return [s / 4, (y[0] + x[1]) / s, (z[0] + x[2]) / s, (y[2] - z[1]) / s];
  }
  if (y[1] > z[2]) {
    const s = Math.sqrt(1 + y[1] - x[0] - z[2]) * 2;
    return [(y[0] + x[1]) / s, s / 4, (z[1] + y[2]) / s, (z[0] - x[2]) / s];
  }
  const s = Math.sqrt(1 + z[2] - x[0] - y[1]) * 2;
  return [(z[0] + x[2]) / s, (z[1] + y[2]) / s, s / 4, (x[1] - y[0]) / s];
}

/** Part of the way from one turn to another, the short way. */
export function nlerp(a: Quat, b: Quat, t: number): Quat {
  const side = a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3] < 0 ? -1 : 1;
  const q = [0, 1, 2, 3].map((i) => lerp(a[i] as number, (b[i] as number) * side, t)) as [number, number, number, number];
  const l = Math.hypot(...q) || 1;
  return [q[0] / l, q[1] / l, q[2] / l, q[3] / l];
}

/** Smooth columns of numbers through keyed rows `[at, a, b, ...]`. */
export function profile(rows: readonly (readonly number[])[]): (at: number) => number[] {
  const first = rows[0] as readonly number[];
  const last = rows[rows.length - 1] as readonly number[];
  return (at) => {
    if (at <= (first[0] as number)) return first.slice(1);
    if (at >= (last[0] as number)) return last.slice(1);
    let i = 0;
    while ((rows[i + 1] as readonly number[])[0]! < at) i += 1;
    const p1 = rows[i] as readonly number[];
    const p2 = rows[i + 1] as readonly number[];
    const p0 = rows[i - 1] ?? p1;
    const p3 = rows[i + 2] ?? p2;
    const [x0, x1, x2, x3] = [p0[0]!, p1[0]!, p2[0]!, p3[0]!];
    const h = x2 - x1;
    const t = (at - x1) / h;
    return p1.slice(1).map((_, k) => {
      const [y0, y1, y2, y3] = [p0[k + 1]!, p1[k + 1]!, p2[k + 1]!, p3[k + 1]!];
      const d = (y2 - y1) / h;
      // Slopes held so that the curve never overshoots its keys.
      const slope = (a: number, b: number): number => (a * b <= 0 ? 0 : (2 * a * b) / (a + b));
      const m1 = x1 === x0 ? d : slope((y1 - y0) / (x1 - x0), d);
      const m2 = x3 === x2 ? d : slope(d, (y3 - y2) / (x3 - x2));
      const t2 = t * t;
      const t3 = t2 * t;
      return y1 * (2 * t3 - 3 * t2 + 1) + m1 * h * (t3 - 2 * t2 + t) + y2 * (3 * t2 - 2 * t3) + m2 * h * (t3 - t2);
    });
  };
}
