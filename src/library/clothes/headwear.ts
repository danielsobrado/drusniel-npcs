import art from '../../config/appearance.generated.json';
import type { HairRoom } from '../body/hair';
import type { Figure } from '../body/Figure';
import { outsideNeck } from '../body/neck';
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
    const fold = figure.far ? 0 : 0.015 * Math.sin(away * 8 + Math.sin(round * 2 + seed) * 1.5) * smooth(0, 0.32, t);
    const drapeFolds = peak > 0 && !figure.far ? (0.014 * Math.sin(round * 5 + t * 4.5 + seed) + 0.006 * Math.cos(round * 9 - t * 6 + seed * 1.7)) * smooth(0.05, 0.35, t) * smooth(0.95, 0.4, t) : 0;
    const crown = peak * Math.exp(-(((away - 1.9) / 0.52) ** 2)) * Math.max(0, Math.cos(round)) ** 1.45;
    // A medieval hood hangs loosely off the temples, cheeks and brow with a rolled rim, gravity folds and deep shaded interior.
    const browOverhang = peak > 0 ? smooth(0.48, 0, t) : 0;
    const sideDrape = peak > 0 ? 0.036 * (0.35 + 0.65 * Math.sin(Math.abs(round)) ** 1.8) * smooth(0.78, 0.06, t) : 0;
    const jawBillow = peak > 0 ? 0.026 * smooth(0.55, 1.9, Math.abs(round)) * smooth(2.65, 1.5, Math.abs(round)) * smooth(0.65, 0.04, t) : 0;
    const topLoft = peak > 0 ? 0.022 * Math.max(0, Math.cos(round)) ** 1.4 * smooth(0.7, 0.04, t) : 0;
    const rimRoll = peak > 0 && row === 1 ? 0.008 : 0;
    const off = row === 0 ? 0.005 : lift + sideDrape + jawBillow + topLoft + rimRoll + fold + drapeFolds + crown;
    const moved = along(p, direction, off);
    // Project the upper/side opening of a hood forward into shadow, tapering cleanly to zero at the chin.
    const forward = peak > 0 && row > 0 ? 0.072 * browOverhang * Math.max(0, 0.52 + 0.48 * Math.cos(round)) ** 1.15 : 0;
    const placed: Vec3 = [moved[0], moved[1], moved[2] + forward];
    const shade = row === 0 ? 0.1 : row === 1 ? 0.62 : row === 2 ? 0.88 : 0.94 + (fold + drapeFolds) * 14;
    return { p: head.world(placed), w: HEAD, shade, edge: row === 1 ? 1 : 0 };
  });
}

/** Metres between a throat and the neck of a hood, for a middling breadth: the few rows of a neck cut its curve short. */
const CLEAR = 0.02;

/** How steeply below the middle of the head the neck of a hood begins: under the chin before, at the nape behind. */
const TUCK = profile([[0, 2.4], [Math.PI / 2, 1.25], [Math.PI, 0.6]]);

/** The neck of a hood. What lies on the shoulders goes over its lower edge: see `shoulders` in outer.ts. */
function cowl(figure: Figure, zone: Zone): void {
  const { frame, torso, head, draft } = figure;
  const seed = figure.dna.seed * 31;
  const k = frame.wide;
  const clear = outsideNeck(figure);
  draft.grid({ zone, cols: figure.count(48, 12), rows: figure.count(10, 4), closed: true }, (u, v) => {
    const angle = u * Math.PI * 2;
    const t = 1 - v;
    // It begins on the skin inside the hood, whatever the size of the head, so that no edge of it stands free.
    const down = normalize([Math.sin(angle), -TUCK(Math.abs(angle > Math.PI ? angle - 2 * Math.PI : angle))[0]!, Math.cos(angle)]);
    const skin = head.cast(down);
    const sideLoft = 0.02 + 0.036 * Math.abs(Math.sin(angle)) ** 1.4;
    const top = head.world(along(scale(skin, Math.min(1, UNDER_CHIN / length(skin))), down, sideLoft));
    const foot = torso.at(0.92, angle, 0.018 * k);
    // A chin can hang as low as the shoulders.
    const low = Math.min(foot[1], top[1] - 0.02 * k);
    const drape = figure.far ? 0 : (0.068 * Math.sin(angle * 6 + seed) + 0.03 * Math.sin(t * Math.PI * 2 + Math.sin(angle * 2))) * Math.sin(Math.PI * t);
    const out = t ** 1.18 + drape;
    let p: Vec3 = [lerp(top[0], foot[0], out), lerp(top[1], low, t), lerp(top[2], foot[2], out)];
    // A throat stands out before the line from chin to chest.
    for (let i = 0; i < 4; i += 1) p = along(p, [Math.sin(angle), 0, Math.cos(angle)], Math.max(0, (figure.far ? 1.5 : 1) * CLEAR * k - head.distance(p)) * smooth(0, 0.1, t) * smooth(1, 0.6, t));
    p = clear(p, (figure.far ? 1.5 : 1) * CLEAR * k);
    // Its top turns with the hood it is tucked into.
    const own = smooth(0.45, 0, t);
    const w = [['Head', own] as const, ...torso.yoke(lerp(1, 0.92, smooth(0.3, 0.8, t)), angle).map(([bone, part]) => [bone, part * (1 - own)] as const)];
    return { p, w, shade: lerp(0.45, 0.96, smooth(0.08, 0.58, t)) + drape * 0.9 };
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
    wrap(figure, 'second', [0.74, 1.04, 1.42], 0.066, 0.095);
    cowl(figure, 'second');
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

