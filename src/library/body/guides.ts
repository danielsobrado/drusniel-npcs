import { seedStream } from '../random';
import { add, along, cross, dot, length, normalize, scale, smooth, sub, type Vec3 } from '../vec';
import type { Figure } from './Figure';
import { headDirection } from './buildHead';
import { scalpMask } from './hairline';
import { keepOff } from './Lock';

const tau = 2 * Math.PI;
function project(v: Vec3, n: Vec3): Vec3 {
  const t = along(v, n, -dot(v, n));
  if (length(t) > 1e-5) return normalize(t);
  return Math.abs(n[2]) < 0.99 ? normalize(along([0, 0, -1], n, n[2])) : normalize(along([1, 0, 0], n, -n[0]));
}

function strand(figure: Figure, points: Vec3[], width: number, normal: Vec3) {
  const rows = points.length - 1;
  const axes = points.map((_, i) => normalize(sub(points[Math.min(rows, i + 1)]!, points[Math.max(0, i - 1)]!)));
  const frames = axes.map((axis, i) => {
    if (i > 0) {
      const prev = axes[i - 1]!;
      const sum = add(prev, axis);
      const d = 1 + dot(prev, axis);
      if (d > 1e-5) normal = along(normal, sum, -dot(normal, axis) / d);
    }
    normal = project(normal, axis);
    return { normal, side: cross(axis, normal) };
  });
  figure.draft.grid({ zone: 'hair', closed: true, cols: 3, rows: rows + 2 }, (u, v) => {
    const row = Math.round(v * (rows + 2)) - 1;
    const i = Math.min(rows, Math.max(0, row));
    const { normal, side } = frames[i]!;
    const r = row < 0 || row > rows ? 0 : width * Math.max(0.07, (1 - i / rows) ** 0.8);
    const offset = add(scale(normal, r * Math.cos(tau * u)), scale(side, r * Math.sin(tau * u)));
    return { p: add(points[i]!, offset), w: [['Head', 1]], shade: 0.54 + (0.4 * i) / rows };
  });
}

/** Spend only the triangles left after all required coverage has been built. */
export function scalpGuides(figure: Figure, brow: number, depth: number, arc: number): void {
  const { dna, frame, head, draft } = figure;
  const a = dna.appearance!;
  const [maximum, steps, budget] = a.dialogue
    ? ([96, 8, 72000] as const)
    : figure.near
      ? ([48, 5, 57500] as const)
      : ([12, 3, 14837] as const);
  const count = Math.min(maximum, Math.floor((budget - draft.index.length / 3) / (6 * (steps + 2))));
  if (count < 1) return;
  const draw = (channel: string) => seedStream(a.identity!, 'realism.1.' + channel, 0).next();
  const recession = 0.055 * smooth(0.55, 0.95, a.age) * draw('recede');
  const candidates = Array.from({ length: 512 }, (_, i) => ({ i, rank: draw('rank.' + i) })).sort(
    (a, b) => a.rank - b.rank || a.i - b.i
  );
  let remaining = count;
  draft.role = 'hair';
  for (const { i } of candidates) {
    const jitter = (axis: string) => 0.7 * (draw('root.' + i + '.' + axis) - 0.5);
    const direction = headDirection(((i % 32) + 0.5 + jitter('x')) / 32, ((i >> 5) + 0.5 + jitter('y')) / 16);
    const local = head.cast(direction);
    if (scalpMask(local, brow + recession * Math.exp(-((Math.abs(local[0]) - 0.21) / 0.085))) < 0.9) continue;
    const normal = head.normal(local);
    const root = along(head.world(local), normal, depth * frame.headHeight - 0.0004);
    if (figure.earBounds.some((b) => length(sub(root, b.centre)) < b.radius + 0.002)) continue;
    const tied = ['bun', 'ponytail', 'braid'].includes(dna.hair.style);
    const target = head.world([tied ? 0 : local[0] * 0.8, tied ? 0.06 : local[1] - 0.34, -0.53]);
    const step = (arc * frame.headHeight * (0.87 + 0.26 * draw('length.' + i))) / steps;
    const width = 0.0012 + 0.001 * draw('width.' + i);
    const path = [root];
    const tangent = (p: Vec3) => project(sub(target, p), head.normal(head.local(p)));
    for (let k = 1; k <= steps; k++) {
      const last = path[k - 1]!;
      const mid = along(last, tangent(last), step * 0.5);
      let next = along(last, tangent(mid), step);
      const gap = Math.max(width + 0.0005, depth * frame.headHeight + 0.0008);
      for (let pass = 0; pass < 3; pass++) next = keepOff(figure, next, gap);
      if (head.distance(next) < width + 0.0002 || length(sub(last, next)) < 0.0003) break;
      path.push(next);
    }
    if (path.length < 3) continue;
    strand(figure, path, width, normal);
    if (--remaining === 0) break;
  }
}
