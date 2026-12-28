import { mix3, type Vec3 } from '../vec';
import type { Net } from './Net';
import { TUSK_POINTS } from './teeth';

interface Bead { readonly at: Vec3; readonly thick: number }

/** The middle line of every tusk of a net, and how thick it is there. */
function lines(tusks: Net): Bead[][] {
  const rings: Bead[] = [];
  for (let i = 0; i < tusks.points.length; i += TUSK_POINTS) {
    const ring = tusks.points.slice(i, i + TUSK_POINTS);
    const at = [0, 1, 2].map((k) => ring.reduce((sum, p) => sum + p[k]!, 0) / TUSK_POINTS) as unknown as Vec3;
    rings.push({ at, thick: Math.hypot(ring[0]![0] - at[0], ring[0]![1] - at[1], ring[0]![2] - at[2]) });
  }
  const half = rings.length / 2;
  return [rings.slice(0, half), rings.slice(half)];
}

/**
 * Lips make way for tusks: skin that lies in one, or close by, is pressed aside, forward and down before it and only a
 * little back behind it, where the teeth are. It is asked of a pose, as lips slide along the tusks when they move.
 */
export function yieldTo(tusks: Net): (p: Vec3) => Vec3 {
  const both = lines(tusks);
  return (p) => {
    let [x, y, z] = p;
    for (const line of both) for (let i = 1; i < line.length; i += 1) {
      const [a, b] = [line[i - 1]!, line[i]!];
      const d: Vec3 = [b.at[0] - a.at[0], b.at[1] - a.at[1], b.at[2] - a.at[2]];
      const span = d[0] ** 2 + d[1] ** 2 + d[2] ** 2;
      if (span < 1e-14) continue;
      const t = ((x - a.at[0]) * d[0] + (y - a.at[1]) * d[1] + (z - a.at[2]) * d[2]) / span;
      if (t < 0 || t > 1) continue;
      const c = mix3(a.at, b.at, t);
      const thick = a.thick + (b.thick - a.thick) * t;
      const [u, v, w] = [x - c[0], y - c[1], z - c[2]];
      const off = Math.hypot(u, v, w);
      const reach = thick * REACH;
      if (off >= reach || off < 1e-6) continue;
      // From the middle of the tusk to its side; what already lies beside it gives way a little, too.
      const push = (thick + (reach - thick) * (off / reach) ** 1.5 - off) / off;
      x += u * push;
      y += v * push;
      z += w * push * (w < 0 ? 0.35 : 1);
    }
    return [x, y, z];
  };
}

const REACH = 2.1;
