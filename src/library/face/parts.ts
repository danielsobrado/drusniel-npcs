import type { Field } from '../body/fields';
import type { Vec3 } from '../vec';

// The parts of body/fields.ts again, mirrored and without a list for every step: a face asks them ten million times.

/** An ellipsoid on both sides, or in the middle where its x is 0. */
export function egg([cx, cy, cz]: Vec3, [rx, ry, rz]: Vec3): Field {
  const [ax, ay, az] = [1 / (rx * rx), 1 / (ry * ry), 1 / (rz * rz)];
  const least = -Math.min(rx, ry, rz);
  return (p) => {
    const x = (cx === 0 ? p[0] : Math.abs(p[0])) - cx;
    const y = p[1] - cy;
    const z = p[2] - cz;
    const [X, Y, Z] = [x * x * ax, y * y * ay, z * z * az];
    const slope = Math.sqrt(X * ax + Y * ay + Z * az);
    if (slope < 1e-9) return least;
    const near = Math.sqrt(X + Y + Z);
    return (near * (near - 1)) / slope;
  };
}

/** A rod on both sides, thick `ra` at one end and `rb` at the other. */
export function bone(a: Vec3, b: Vec3, ra: number, rb: number): Field {
  const [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const span = 1 / (dx * dx + dy * dy + dz * dz);
  return (p) => {
    const x = Math.abs(p[0]) - a[0];
    const y = p[1] - a[1];
    const z = p[2] - a[2];
    const t = Math.min(1, Math.max(0, (x * dx + y * dy + z * dz) * span));
    const [u, v, w] = [x - dx * t, y - dy * t, z - dz * t];
    return Math.sqrt(u * u + v * v + w * w) - ra - (rb - ra) * t;
  };
}
