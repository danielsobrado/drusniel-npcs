import type { Chart } from '../body/MeshDraft';

export interface Atlas {
  /** Pixels to a metre. */
  readonly scale: number;
  /** Corner of every chart in pixels. */
  readonly corners: readonly (readonly [number, number])[];
}

/** Pixels left free round a chart, so that mipmaps do not mix neighbours. */
const GUTTER = 3;

function shelves(charts: readonly Chart[], order: readonly number[], size: number, scale: number): [number, number][] | null {
  const corners: [number, number][] = [];
  let [x, y, tall] = [0, 0, 0];
  for (const i of order) {
    const { width, height } = charts[i] as Chart;
    const [w, h] = [Math.ceil(width * scale) + GUTTER * 2, Math.ceil(height * scale) + GUTTER * 2];
    if (w > size) return null;
    if (x + w > size) [x, y, tall] = [0, y + tall, 0];
    if (y + h > size) return null;
    corners[i] = [x + GUTTER, y + GUTTER];
    x += w;
    tall = Math.max(tall, h);
  }
  return corners;
}

/** Lays rectangles of surface side by side on a square, all at the same scale and as large as they fit. */
export function packAtlas(charts: readonly Chart[], size: number): Atlas {
  const order = charts.map((_, i) => i).sort((a, b) => charts[b]!.height - charts[a]!.height);
  let [low, high] = [0, size / Math.max(...charts.map(({ width, height }) => Math.max(width, height)))];
  let best: Atlas | null = null;
  for (let i = 0; i < 18; i += 1) {
    const scale = (low + high) / 2;
    const corners = shelves(charts, order, size, scale);
    if (corners) {
      best = { scale, corners };
      low = scale;
    } else high = scale;
  }
  if (!best) throw new Error(`A texture of ${size} pixels is too small for this body.`);
  return best;
}
