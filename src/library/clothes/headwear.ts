import art from '../../config/appearance.generated.json';
import type { HairRoom } from '../body/hair';
import type { Figure } from '../body/Figure';
import type { Zone } from '../body/MeshDraft';
import type { NpcWear } from '../catalog';
import { along, length, lerp, normalize, profile, scale, smooth, type Vec3 } from '../vec';
import { lump, rod } from './shapes';

type Hat = NpcWear['head'];
const HEAD = [['Head', 1]] as const;
/** Farther than this from the middle of the head, in heads, only the neck goes on. */
const UNDER_CHIN = 0.57;

export const HAIR_UNDER: Readonly<Record<Hat, HairRoom>> = {
  none: 'free', circlet: 'free', cap: 'brim', strawHat: 'brim', wideHat: 'brim', pointedHat: 'brim', helmet: 'brim', minerHelmet: 'brim', hood: 'covered', coif: 'covered', headscarf: 'covered'
};

/** Cloth drawn over the skull from a line round it up to the crown. `line` is an angle above the middle of the head. */
function skullCap(figure: Figure, zone: Zone, line: (turn: number) => number, lift: (v: number, turn: number) => number, flush = 0): void {
  const { head, draft } = figure;
  const last = figure.count(16, 5);
  draft.grid({ zone, cols: figure.count(44, 10), rows: last, closed: true }, (u, v) => {
    const turn = (u * 2 - 1) * Math.PI;
    const row = Math.round(v * last);
    const t = Math.max(0, (row - 1) / (last - 1));
    const rise = lerp(line(Math.abs(turn)), Math.PI / 2, t);
    const direction: Vec3 = [Math.sin(turn) * Math.cos(rise), Math.sin(rise), Math.cos(turn) * Math.cos(rise)];
    const p = head.cast(direction);
    return { p: head.world(along(p, direction, row === 0 ? -0.004 : lift(t, turn))), w: HEAD, shade: row === 0 ? 0.35 : 0.96, edge: row <= 2 ? 1 : 0, flush };
  });
}

/** Cloth round the whole head with an opening for the face. */
function wrap(figure: Figure, zone: Zone, open: readonly [top: number, side: number, chin: number], lift: number, peak = 0): void {
  const { head, draft, dna } = figure;
  const last = figure.count(26, 7);
  const seed = dna.seed * 9;
  const opening = profile([[0, open[0]], [Math.PI / 2, open[1]], [Math.PI, open[2]]]);
  draft.grid({ zone, cols: figure.count(48, 12), rows: last, closed: true, inside: head.world([0, 0, -0.05]) }, (u, v) => {
    const round = (u * 2 - 1) * Math.PI;
    const row = Math.round(v * last);
    const t = Math.max(0, (row - 1) / (last - 1));
    const style = figure.dna.appearance;
    const tilt = style ? art.construction[style.culture][2]! * Math.sin(round) / head.frame.headHeight : 0;
    const away = lerp(opening(Math.abs(round))[0]!+tilt, Math.PI, t);
    const direction: Vec3 = [Math.sin(round) * Math.sin(away), Math.cos(round) * Math.sin(away), Math.cos(away)];
    const skin = head.cast(direction);
    // Under the chin it closes across the throat instead of running down the neck.
    const p = scale(skin, Math.min(1, UNDER_CHIN / length(skin)));
    const fold = figure.far ? 0 : 0.008 * Math.sin(away * 9 + Math.sin(round * 2 + seed) * 1.4) * smooth(0, 0.3, t);
    const crown = peak * Math.exp(-(((away - 2.0) / 0.5) ** 2)) * Math.max(0, Math.cos(round)) ** 2;
    const off = row === 0 ? 0.004 : lift + fold + crown + (row === 1 ? lift * 0.3 : 0);
    return { p: head.world(along(p, direction, off)), w: HEAD, shade: row === 0 ? 0.3 : 0.95 + fold * 14, edge: row <= 2 ? 1 : 0 };
  });
}

/** The part of a hood that lies on the shoulders. */
function cowl(figure: Figure, zone: Zone, reach: number): void {
  const { frame, torso, head, draft } = figure;
  const throat = head.world([0, -0.4, -0.04]);
  const last = figure.count(14, 5);
  const seed = figure.dna.seed * 31;
  draft.grid({ zone, cols: figure.count(48, 12), rows: last, closed: true }, (u, v) => {
    const angle = u * Math.PI * 2;
    const t = 1 - v;
    const share = lerp(1.0, 0.92 - reach * 0.24, t);
    const y = lerp(throat[1], torso.y(share), smooth(0, 0.35, t));
    const neck = 0.084 * frame.wide * figure.dna.body.neck ** 0.6;
    const wide = smooth(0, 0.7, t) * reach;
    const shoulder = frame.shoulder[0] * wide * 0.98;
    const fold = figure.far ? 0 : 0.005 * frame.wide * Math.sin(angle * 9 + seed) * t;
    // It lies over whatever is worn beneath.
    const body = torso.ring(Math.min(1, share), 0.036 * frame.wide);
    const over = smooth(0.1, 0.5, t);
    const side = Math.max(neck + shoulder, lerp(neck, body.side, over)) + fold;
    const below = Math.cos(angle) >= 0 ? body.front : body.back ?? body.front;
    const deep = Math.max(neck, lerp(neck, below + torso.swell(angle, share), over)) + fold;
    return {
      p: [Math.sin(angle) * side, y, torso.ring(0.95).c[2] + Math.cos(angle) * deep],
      w: t < 0.25 ? [['Neck', 0.7], ['Spine2', 0.3]] : torso.yoke(Math.min(0.96, share), angle), shade: lerp(0.6, 1, smooth(0.05, 0.5, t)), edge: v < 0.12 ? 1 : 0
    };
  });
}

/** A hat turned on a lathe: rows of radius, height and whether the edge there is a trimmed one. */
function lathe(figure: Figure, zone: Zone, rows: readonly (readonly [radius: number, y: number, edge?: number])[], { droop = 0, lean = 0, crumple = 0, back = -0.045, flush = 0 } = {}): void {
  const { head, draft, dna } = figure;
  const seed = dna.seed * 17;
  const last = rows.length - 1;
  const inner = head.world([0, 0.2, back]);
  const top = rows[last]![1];
  draft.grid({ zone, cols: figure.count(48, 12), rows: last, closed: true, ...(zone === 'glow' ? { inside: inner } : {}) }, (u, v) => {
    const turn = u * Math.PI * 2;
    const [radius, y, edge = 0] = rows[Math.round(v * last)]!;
    const out = smooth(0.45, 1, radius);
    const wave = (Math.sin(turn * 2 + seed) * 0.6 + Math.sin(turn * 3 + seed * 1.7) * 0.4) * droop * out;
    const rise = smooth(0.4, top, y);
    const dent = figure.far ? 0 : crumple * Math.sin(y * 26 + turn * 1.0 + seed) * rise * (1 - rise * 0.6);
    const r = radius * (1 + dent);
    return { p: head.world([Math.sin(turn) * r * head.wide, y + wave - droop * out * 0.6, back + Math.cos(turn) * r * (1.17 - out * 0.12) - lean * rise * rise]), w: HEAD, shade: row(v, last, radius), edge, flush };
  });
  function row(v: number, count: number, radius: number): number {
    return Math.round(v * count) <= 2 && radius > 0.4 ? 0.5 : 0.97;
  }
}

const BRIM = (wide: number, y: number, dip: number): [number, number, number?][] => [[0.33, y - 0.02], [lerp(0.33, wide, 0.5), y - dip * 0.35 - 0.012], [wide - 0.02, y - dip - 0.01], [wide, y - dip], [wide - 0.02, y - dip + 0.012, 1], [lerp(0.35, wide, 0.5), y - dip * 0.35 + 0.012], [0.36, y + 0.012]];

const HATS: Readonly<Record<Hat, (figure: Figure) => void>> = {
  none: () => undefined,
  cap: (figure) => {
    skullCap(figure, 'main', profileOf([0, 0.68], [1.2, 0.3], [2, 0.02], [Math.PI, -0.14]), (v, turn) => 0.03 + 0.045 * Math.sin(Math.PI * Math.min(1, v * 1.1)) + 0.012 * Math.sin(turn * 3 + v * 4) * v);
  },
  coif: (figure) => {
    wrap(figure, 'linen', [0.82, 1.02, 1.42], 0.026);
  },
  headscarf: (figure) => {
    wrap(figure, 'second', [0.76, 1.12, 1.62], 0.034);
    const nape = figure.head.cast(normalize([0, -0.35, -1]));
    for (const x of figure.far ? [] : [-1, 1]) rod(figure, 'second', [figure.head.world([0, nape[1], nape[2] - 0.03]), figure.head.world([x * 0.05, nape[1] - 0.14, nape[2] - 0.07]), figure.head.world([x * 0.08, nape[1] - 0.3, nape[2] - 0.05])], (v) => (0.02 + v * 0.035) * figure.frame.headHeight, HEAD, { flat: 0.35, facing: [1, 0, 0] });
  },
  hood: (figure) => {
    wrap(figure, 'second', [0.7, 1.0, 1.36], 0.07, 0.09);
    cowl(figure, 'second', 0.95);
  },
  strawHat: (figure) => lathe(figure, 'straw', [...BRIM(0.86, 0.2, 0.05), [0.345, 0.24, 1], [0.335, 0.31, 1], [0.335, 0.32], [0.315, 0.44], [0.25, 0.5], [0.12, 0.525], [0, 0.53]], { droop: 0.03 }),
  wideHat: (figure) => lathe(figure, 'main', [...BRIM(0.76, 0.21, 0.03), [0.35, 0.25, 1], [0.345, 0.31, 1], [0.34, 0.32], [0.32, 0.45], [0.27, 0.53], [0.14, 0.545], [0, 0.52]], { droop: 0.05 }),
  pointedHat: (figure) => lathe(figure, 'main', [...BRIM(0.88, 0.22, 0.05), [0.35, 0.27, 1], [0.34, 0.34, 1], [0.33, 0.35], [0.28, 0.5], [0.22, 0.66], [0.165, 0.82], [0.11, 0.98], [0.055, 1.12], [0.02, 1.19], [0, 1.2]], { droop: 0.05, lean: 0.24, crumple: 0.09 }),
  circlet: (figure) => {
    const { head } = figure;
    const ring = Array.from({ length: 33 }, (_, i) => {
      const turn = (i / 32) * Math.PI * 2 + Math.PI;
      const p = head.cast(normalize([Math.sin(turn), 0.62, Math.cos(turn)]));
      return head.world(along(p, normalize([p[0], 0, p[2]]), figure.dna.hair.style === 'bald' ? 0.008 : 0.05));
    });
    const thick = 0.017 * figure.frame.headHeight;
    rod(figure, 'metal', ring, thick, HEAD, { cols: 6, rows: 32, flat: 1.5, facing: [0, 1, 0] });
    if (!figure.far) lump(figure, { zone: 'glow', c: along(ring[16]!, [0, 0, 1], thick * 0.7), half: [thick * 1.5, thick * 2, thick], square: 2, w: HEAD, cols: 8, rows: 3 });
  },
  helmet: (figure) => {
    const { head } = figure;
    skullCap(figure, 'metal', profileOf([0, 0.62], [0.7, 0.5], [1.2, 0.06], [2, -0.12], [Math.PI, -0.26]), (v) => 0.05 + 0.05 * v ** 3);
    const brow = head.before(0, 0.2);
    if (!figure.far) rod(figure, 'metal', [head.world([0, 0.27, brow[2] + 0.03]), head.world([0, 0.1, brow[2] + 0.055]), head.world([0, -0.09, head.marks.noseTip[2] + 0.022])], (v) => (0.03 - v * 0.008) * figure.frame.headHeight, HEAD, { flat: 0.4, facing: [1, 0, 0] });
  },
  minerHelmet: (figure) => {
    const { head } = figure;
    lathe(figure, 'metal', [...BRIM(0.5, 0.19, 0.03), [0.36, 0.24], [0.35, 0.36], [0.29, 0.49], [0.17, 0.555], [0, 0.575]]);
    const front = head.world([0, 0.33, 0.42]);
    const r = 0.075 * figure.frame.headHeight;
    lump(figure, { zone: 'metal', c: front, up: [0, 0, 1], facing: [0, 1, 0], half: [r, r * 0.7, r], square: 2, w: HEAD, cols: 12, rows: 3 });
    lump(figure, { zone: 'glow', c: along(front, [0, 0, 1], r * 0.55), up: [0, 0, 1], facing: [0, 1, 0], half: [r * 0.75, r * 0.5, r * 0.75], square: 2, w: HEAD, cols: 10, rows: 2 });
  }
};

function profileOf(...rows: readonly (readonly [number, number])[]): (at: number) => number {
  const curve = profile(rows);
  return (at) => curve(at)[0]!;
}

export function buildHeadwear(figure: Figure): void {
  HATS[figure.dna.wear.head](figure);
}

