import type { Figure } from '../body/Figure';
import { tube, type Weights, type Zone } from '../body/MeshDraft';
import { add, along, clamp, cross, mix3, normalize, scale, type Vec3 } from '../vec';
import type { Cover } from './Cover';

export interface LumpOptions {
  readonly zone: Zone;
  readonly c: Vec3;
  /** Which way its length and its front look. */
  readonly up?: Vec3;
  readonly facing?: Vec3;
  /** Half its width, length and depth. */
  readonly half: Vec3;
  readonly square?: number;
  readonly w: Weights;
  readonly cols?: number;
  readonly rows?: number;
  readonly shade?: number;
  readonly edge?: number;
  /** Width by its length: 1 where it is as wide as `half`. */
  readonly form?: (v: number) => number;
  readonly ends?: 'round' | 'hem' | 'flat';
}

/** A rounded box, bag or knob. */
export function lump(figure: Figure, { zone, c, up = [0, 1, 0], facing = [0, 0, 1], half, square = 3.4, w, cols = 16, rows = 6, shade = 0.95, edge = 0, form, ends = 'round' }: LumpOptions): void {
  const [wide, tall, deep] = half;
  const round = ends === 'round' ? Math.min(wide, deep) * 0.9 : 0;
  const span = Math.max(tall - round, tall * 0.2);
  tube(figure.draft, { zone, cols: figure.count(cols, 6), rows: figure.count(rows, 2), facing, caps: [ends, ends] }, (v) => {
    const size = form?.(v) ?? 1;
    return { c: along(c, up, (v * 2 - 1) * span), front: deep * size, side: wide * size, square, w, shade, edge };
  });
}

/** A round stick through points; `radius` may change along it. */
export function rod(figure: Figure, zone: Zone, path: readonly Vec3[], radius: number | ((v: number) => number), w: Weights, { cols = 9, rows = 8, shade = 0.95, flat = 1, facing = [0, 0, 1] as Vec3 } = {}): void {
  const at = (v: number): Vec3 => {
    const x = clamp(v) * (path.length - 1);
    const i = Math.min(path.length - 2, Math.floor(x));
    return mix3(path[i] as Vec3, path[i + 1] as Vec3, x - i);
  };
  tube(figure.draft, { zone, cols: figure.count(cols, 4), rows: Math.max(path.length - 1, figure.count(rows, 1)), facing, caps: ['round', 'round'] }, (v) => {
    const r = typeof radius === 'number' ? radius : radius(v);
    return { c: at(v), front: r, side: r * flat, w, shade };
  });
}

/** A strap over a garment, through places given as angle and share of the trunk. */
export function strap(figure: Figure, cover: Cover, zone: Zone, places: readonly (readonly [angle: number, share: number])[], width: number): void {
  if (figure.far) return;
  const wide = width * figure.frame.wide;
  const steps = figure.count(26, 10);
  const place = (v: number): [number, number] => {
    const x = clamp(v) * (places.length - 1);
    const i = Math.min(places.length - 2, Math.floor(x));
    const t = x - i;
    const [a, b] = [places[i]!, places[i + 1]!];
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  };
  const middle = (v: number, lift: number): Vec3 => {
    const [angle, share] = place(v);
    return cover.onSurface(cover.y(share), angle, lift, true);
  };
  figure.draft.grid({ zone, cols: steps, rows: 3 }, (u, v) => {
    const c = middle(u, 0.009);
    const out = normalize(add(middle(u, 0.05), scale(c, -1)));
    const way = normalize(add(middle(u + 0.02, 0), scale(middle(u - 0.02, 0), -1)));
    const across = figure.dna.appearance ? normalize(cross(out,way)) : cross(out,way);
    const row = Math.round(v * 3);
    const [angle, share] = place(u);
    return { p: along(along(c, across, wide * [-0.5, -0.5, 0.5, 0.5][row]!), out, row === 0 || row === 3 ? (figure.dna.appearance ? -0.006 : -0.012) : 0), w: cover.weights(cover.y(share), angle), shade: 0.95 };
  });
}
