import { groom } from '../../config/portrait.generated.json';
import type { HairStyle } from '../catalog';
import { along, cross, lerp, normalize, smooth, sub, type Vec3 } from '../vec';
import type { Figure } from './Figure';
import { headWeights } from './headWeights';
import { beardMask, fromWhorl, scalpMask } from './hairline';
import type { Weights } from './MeshDraft';

/** A lock that lies on the skin from `v` 0 to 1 and ends in a point. `rise` is how far its middle stands off. */
function lying({ draft, head, near }: Figure, path: (v: number) => Vec3, width: number, rise: (v: number, p: Vec3) => number, tone: number, weights: (p: Vec3) => Weights = () => [['Head', 1]]): void {
  const rows = near ? 5 : 3;
  const points = Array.from({ length: rows + 1 }, (_, i) => path(i / rows));
  const inside = head.world([0, 0, 0]);
  draft.grid({ zone: 'hair', cols: 2, rows, inside }, (u, v) => {
    const i = Math.round(v * rows);
    const p = points[i]!;
    const normal = head.normal(p);
    const way = normalize(sub(points[Math.min(rows, i + 1)]!, points[Math.max(0, i - 1)]!));
    const across = u * 2 - 1;
    const half = width * (0.35 + 0.65 * smooth(0, 0.3, v)) * (1 - 0.96 * smooth(0.35, 1, v));
    const out = along(along(p, cross(normal, way), across * half), normal, rise(v, p) - Math.abs(across) * half * 0.45);
    return { p: head.world(out), w: weights(p), shade: tone * lerp(0.72, 1, smooth(0, 0.5, v)) * (1 - 0.12 * Math.abs(across)) };
  });
}

/** Hair that is combed off the brow, and hair that falls toward it. */
const BACK: ReadonlySet<HairStyle> = new Set(['swept', 'long', 'ponytail', 'braid', 'bun']);

/** Locks in layers over the smooth hair, and a hairline of locks and single hairs, all along the skin. */
export function scalpLocks(figure: Figure, brow: number, deep: number): void {
  const { head, dna } = figure;
  const random = figure.random('hairline');
  const part = random.between(-groom.part, groom.part);
  const back = BACK.has(dna.hair.style);
  const at = (turn: number, off: number): Vec3 => head.cast(fromWhorl(turn, off));
  const edge = (turn: number): number => {
    let [low, high] = [0.3, 2.6];
    for (let i = 0; i < 8; i += 1) {
      const middle = (low + high) / 2;
      if (scalpMask(at(turn, middle), brow) > 0.5) low = middle; else high = middle;
    }
    return low;
  };
  const upon = (more: number) => (v: number, p: Vec3): number => deep * scalpMask(p, brow) + 0.002 + more * Math.sin(Math.PI * Math.min(1, 0.12 + v * 0.8));
  const strand = (turn: number, from: number, to: number, drift: number, width: number, more: number): void => {
    const bend = random.around(0, 0.05);
    lying(figure, (v) => at(turn + drift * v + bend * Math.sin(v * Math.PI), lerp(from, to, v)), width, upon(more), random.between(0.74, 1));
  };
  const extra = dna.appearance?.dialogue ? 1.4 : 1;
  const layers = Math.ceil(groom.layers * extra);
  for (let i = 0; i < layers; i += 1) {
    // Turns by the golden angle, so that no two locks of a layer lie in a row.
    const turn = ((i * 2.39996 + random.around(0, 0.2) + Math.PI) % (2 * Math.PI)) - Math.PI;
    const end = edge(turn);
    const [from, long] = [lerp(0.16, Math.max(0.2, end - 0.3), Math.sqrt((i + 0.5) / layers)), random.between(0.42, 0.72)];
    const to = Math.min(end + 0.04, from + long);
    const front = back && Math.abs(turn) < 1.9;
    strand(turn, front ? to : from, front ? from : to, random.around(0.12 * Math.sign(turn - part), 0.1), random.between(0.02, 0.036), deep * 0.16 + 0.002);
  }
  for (const [fine, count] of [[false, Math.ceil(groom.clumps * extra)], [true, Math.ceil(groom.wisps * extra)]] as const) for (let i = 0; i < count; i += 1) {
    const turn = lerp(-1.95, 1.95, (i + random.next()) / count);
    const end = edge(turn);
    const side = Math.sign(turn - part);
    const out = end + random.between(fine ? 0.02 : 0, fine ? 0.06 : 0.03);
    const width = fine ? random.between(0.002, 0.004) : random.between(0.012, 0.022);
    const more = fine ? 0.003 : deep * 0.14 + 0.001;
    if (back) strand(turn, out, out - random.between(0.24, 0.42), side * 0.1, width, more);
    else strand(turn, out - random.between(0.26, 0.4), out + (Math.abs(turn) < 0.9 ? random.between(0, 0.07) : 0), side * random.between(0.05, 0.2), width, more);
  }
}

export function browLine(figure: Figure, v: number): number {
  const { brow } = figure.head.form!.anatomy;
  // Sit lower along the brow ridge with a natural arch peaking around 60% across.
  // On a thick shelf of bone they lie flat.
  const arch = Math.sin(Math.pow(v, 0.82) * Math.PI) * 0.017 * (1 - 0.8 * smooth(0.04, 0.056, brow.thick));
  return brow.y - 0.011 - brow.drop*(1-v) + arch - v*v*0.012;
}

/** Single hairs over a thin shadow of a brow: up beside the nose, outward at the temple. */
export function browLocks(figure: Figure, sign: number, thick: number): void {
  const { head } = figure;
  const random = figure.random('brow.'+sign);
  for (let i=0; i<groom.browLocks; i++) {
    const v = (i+random.next())/groom.browLocks;
    const x = head.marks.eyeX * lerp(0.42,1.55,v);
    const y = browLine(figure,v) + random.around(0,thick*0.75*(1-0.6*v));
    const [out,up] = [0.02+0.016*v, lerp(0.019,-0.012,smooth(0,0.55,v))];
    lying(figure, (t) => head.before((x+out*t)*sign, y+up*t), random.between(0.0022,0.0036), (t) => 0.001+thick*0.28*Math.sin(Math.PI*t), random.between(0.5,0.8));
  }
}

/** A moustache of single hairs, from under the nose out over the corners of the mouth. */
export function lipLocks(figure: Figure, sign: number, thick: number, reach: number): void {
  const { head } = figure;
  const { mouthY } = head.marks;
  const random = figure.random('lip.' + sign);
  for (let i = 0; i < groom.lipLocks; i += 1) {
    const from = reach * 0.85 * (i + random.next()) / groom.lipLocks;
    const long = random.between(0.035, 0.06);
    const y = mouthY + lerp(0.052, 0.03, from / reach) + random.around(0, 0.007);
    lying(figure, (v) => head.before((from + long * v) * sign, y - (0.014 + 0.03 * from / reach) * v - 0.012 * v * v), random.between(0.005, 0.009),
      (v) => thick * (0.45 + 0.5 * Math.sin(Math.PI * Math.min(1, 0.15 + v))), random.between(0.74, 1));
  }
}

/** Locks down the beard from its upper edge to under the chin, longer the lower they grow. */
export function beardLocks(figure: Figure, thick: number, narrow: boolean): void {
  const { head } = figure;
  const random = figure.random('chin');
  const wide = narrow ? 0.32 : 1.3;
  for (let i = 0; i < groom.beardLocks; i += 1) {
    const turn = wide * (2 * (i + random.next()) / groom.beardLocks - 1);
    const at = (tilt: number): Vec3 => head.cast(normalize([Math.sin(turn), tilt, Math.cos(turn)]));
    const top = random.between(-1.15, Math.abs(turn) > 0.5 ? -0.3 : -0.95);
    const fine = i % 3 === 0;
    if (beardMask(at(top)) < 0.5 && !(fine && beardMask(at(top - 0.12)) > 0.5)) continue;
    const long = random.between(0.35, 0.6);
    lying(figure, (v) => {
      const p = at(top - long * v);
      return [p[0], p[1] - thick * 0.9 * v * v * smooth(-0.3, -0.42, p[1]), p[2]];
    }, fine ? random.between(0.004, 0.007) : random.between(0.012, 0.022), (v, p) => beardMask(p) * thick * (0.6 + 0.6 * smooth(-0.2, -0.44, p[1])) * 0.96 + 0.002 + thick * 0.14 * Math.sin(Math.PI * Math.min(1, 0.1 + v)),
    random.between(0.78, 1), (p) => headWeights(figure, p));
  }
}
