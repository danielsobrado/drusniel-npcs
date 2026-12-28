import { protectedMip } from '../../config/materials.generated.json';
import art from '../../config/appearance.generated.json';
import type { Chart } from '../body/MeshDraft';

export interface Atlas {
  /** Pixels to a metre. */
  readonly scale: number;
  readonly gutter: number;
  readonly scales: readonly number[];
  /** Corner of every chart in pixels. */
  readonly corners: readonly (readonly [number, number])[];
}

/** Pixels left free round a chart, so that mipmaps do not mix neighbours. */
export const GUTTER = 2 ** protectedMip;
export const padded = (span: number, gutter: number) => gutter * (2 + Math.ceil((span + 1)/gutter));

function shelves(charts: readonly Chart[], order: readonly number[], size: number, scale: number, gutter: number): [number, number][] | null {
  const corners: [number, number][] = [];
  let [x, y, tall] = [0, 0, 0];
  for (const i of order) {
    const { width, height } = charts[i] as Chart;
    const [w, h] = [padded(width*scale,gutter), padded(height*scale,gutter)];
    if (w > size) return null;
    if (x + w > size) [x, y, tall] = [0, y + tall, 0];
    if (y + h > size) return null;
    corners[i] = [x + gutter + 0.5, y + gutter + 0.5];
    x += w;
    tall = Math.max(tall, h);
  }
  return corners;
}

function priority({ role }: Chart): number {
  switch (role) {
    case 'face': case 'eye': case 'lid': case 'lip': return art.atlas.portrait;
    case 'hand': case 'tool': return art.atlas.hands;
    case 'mouth': case 'body': case 'hair': return art.atlas.minor;
    default: return 1;
  }
}

export function packAtlas(charts: readonly Chart[], size: number, weighted = false): Atlas {
  if (!Number.isSafeInteger(size) || size<=0 || size%2) throw new RangeError('Atlas size must be a positive even integer');
  if (!charts.length || charts.some(c=>!Number.isFinite(c.width+c.height) || c.width<0 || c.height<0)) {
    throw new Error('Invalid NPC atlas bounds');
  }
  let gutter = GUTTER;
  let ordinary = fit(charts, size, gutter);
  while (!ordinary && gutter > 1) {
    gutter /= 2;
    ordinary = fit(charts, size, gutter);
  }
  if (!ordinary) {
    let next = Math.max(1,size);
    while (Number.isFinite(next) && !fit(charts,next,1)) next *= 2;
    throw new Error(`Atlas does not fit at ${size}px. Try ${next}px.`);
  }
  if (!weighted) return ordinary;
  const factors = charts.map(priority);
  const preferred = fit(charts.map((c,i) => ({ ...c, width: c.width*factors[i]!, height: c.height*factors[i]! })), size, gutter);
  if (!preferred) return ordinary;
  const ratio = preferred.scale / ordinary.scale;
  if (ratio < 0.75 || ratio * art.atlas.portrait < 1.25) return ordinary;
  return { ...preferred, scales: factors.map(w => w*preferred.scale) };
}

/** Lays rectangles of surface side by side on a square, all at the same scale and as large as they fit. */
function fit(charts: readonly Chart[], size: number, gutter: number): Atlas | null {
  const order = charts.map((_, i) => i).sort((a, b) => charts[b]!.height - charts[a]!.height || charts[b]!.width - charts[a]!.width || a-b);
  let [low, high] = [0, size / Math.max(...charts.map(({ width, height }) => Math.max(width, height)))];
  let best: Atlas | null = null;
  for (let i = 0; i < 18; i += 1) {
    const scale = (low + high) / 2;
    const corners = shelves(charts, order, size, scale, gutter);
    if (corners) {
      best = { scale, gutter, corners, scales: [] };
      low = scale;
    } else high = scale;
  }
  if (!best) return null;
  return { ...best, scales: charts.map(() => best!.scale) };
}
