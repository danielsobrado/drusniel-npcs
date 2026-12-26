import type { Field } from '../body/fields';
import type { Weights, Zone } from '../body/MeshDraft';
import { SIDES, signOf } from '../rig/Frame';
import { add, clamp, lerp, mix3, smooth, sub, length, type Vec3 } from '../vec';
import { wayThrough, type Beast, type HidePoint } from './Beast';

const UP: Vec3 = [0, 1, 0];

/** Shares of a row of bones by where a value lies between their joints. */
function chain(value: number, joints: readonly (readonly [bone: string, at: number])[]): Weights {
  const weights: [string, number][] = [];
  joints.forEach(([bone, at], i) => {
    const before = joints[i - 1];
    const after = joints[i + 1];
    const rise = before ? smooth(at - (at - before[1]) * 0.45, at + ((after?.[1] ?? at + (at - before[1])) - at) * 0.45, value) : 1;
    const fall = after ? 1 - smooth(after[1] - (after[1] - at) * 0.45, after[1] + ((joints[i + 2]?.[1] ?? after[1] + (after[1] - at)) - after[1]) * 0.45, value) : 1;
    weights.push([bone, Math.min(rise, fall)]);
  });
  return weights;
}

export function trunkWeights({ frame }: Beast, z: number): Weights {
  return chain(z, ['Hips', 'Spine', 'Spine1', 'Chest'].map((bone) => [bone, frame.at(bone)[2]] as const));
}

/** Clumps of wool and tufts of fur, in metres off the hide. */
function woolly({ dna, frame, far }: Beast): (p: Vec3) => number {
  if (dna.form.coat !== 'wool') return () => 0;
  const k = 40 / frame.tall;
  return ([x, y, z]) => frame.tall * (0.05 + (far ? 0 : 0.012 * (Math.sin(x * k + Math.sin(z * k * 0.7)) * Math.sin(y * k * 1.1 + 1) + Math.sin(z * k * 1.05 + Math.sin(y * k)) * 0.8)));
}

function trunk(beast: Beast): void {
  const { frame, dna } = beast;
  const { tall, deep, long } = frame;
  const wool = woolly(beast);
  const axis = tall - deep * 0.47;
  const path = (v: number): Vec3 => [0, axis - deep * 0.03 * Math.sin(v * Math.PI), lerp(-long * 0.42, long * 0.42, v)];
  const flank = tall - deep * dna.body.belly;
  beast.hide({ zone: beast.coat, cols: 52, rows: 56, facing: UP, closed: [true, true] }, (p) => beast.trunk(p) - wool(p), path, () => deep * 1.4, ({ p, up }) => {
    const { shoulders, w } = beside(beast, p);
    return { w, edge: smooth(0.12, -0.62, up) * smooth(flank + deep * 0.5, flank + deep * 0.12, p[1]), shade: lerp(1, 0.62, smooth(-0.1, -0.9, up)) - shoulders * 0.04, flush: smooth(0.72, 1, up) };
  });
}

/** The trunk goes with its spine, shoulders and haunches a little with the legs. */
function beside(beast: Beast, p: Vec3): { w: Weights; shoulders: number } {
  const { frame } = beast;
  const { tall, deep, half, at, fourLegs } = frame;
  const side = p[0] > 0 ? 'Left' : 'Right';
  const beside = smooth(half * 0.25, half * 0.75, Math.abs(p[0]));
  const about = (centre: Vec3): number => Math.exp(-(((p[2] - centre[2]) / (tall * 0.13)) ** 2)) * smooth(tall - deep * 0.15, tall - deep * 0.7, p[1]) * beside;
  const hind = about(at(`${side}Thigh`)) * 0.75;
  const front = fourLegs ? about(at(`${side}UpperArm`)) * 0.7 : 0;
  const own = trunkWeights(beast, p[2]).filter(([, share]) => share > 0).slice(0, 2);
  const rest = 1 - Math.min(0.85, hind + front);
  const sum = own.reduce((all, [, share]) => all + share, 0) || 1;
  return { shoulders: hind + front, w: [...own.map(([bone, share]) => [bone, (share / sum) * rest] as const), [`${side}Thigh`, hind], ...(fourLegs ? [[`${side}UpperArm`, front] as const] : [])] };
}

function neck(beast: Beast): void {
  const { frame, dna } = beast;
  const { at, deep, long, tall, headLength } = frame;
  const wool = woolly(beast);
  const start = add(at('Neck'), [0, -deep * 0.1, -long * 0.16]);
  const path = wayThrough([start, at('Neck'), at('Neck1'), at('Head'), frame.onHead([0, -0.02, 0.26])]);
  const inner = (v: number): number => lerp(deep * 0.62, headLength * 0.36, smooth(0.1, 0.8, v)) * Math.max(1, dna.body.neckThick) * 1.1 + (dna.form.coat === 'wool' ? tall * 0.06 : 0);
  // How far up the neck a point is, in its own length.
  const [low, high] = [at('Neck'), at('Head')];
  const way = sub(high, low);
  const share = (p: Vec3): number => ((p[0] - low[0]) * way[0] + (p[1] - low[1]) * way[1] + (p[2] - low[2]) * way[2]) / (length(way) ** 2);
  beast.hide({ zone: beast.coat, cols: 40, rows: 32, facing: UP, closed: [false, true] }, (p, v) => blended(beast, beast.neck, p, v, 0.42) - wool(p) * smooth(1, 0.55, share(p)), path, inner, ({ p, up }) => {
    const s = share(p);
    return { w: chain(s, [['Chest', -0.55], ['Neck', 0.02], ['Neck1', 0.5], ['Head', 1.02]]), edge: smooth(-0.1, -0.75, up), shade: lerp(1, 0.7, smooth(-0.2, -0.95, up)), flush: smooth(0.7, 1, up) };
  });
}

/** What grows out of the trunk starts as the trunk itself, a hair under it, and becomes its own shape on the way. */
function blended(beast: Beast, own: Field, p: Vec3, v: number, over: number): number {
  const t = smooth(0.04, over, v);
  return (t < 1 ? beast.trunk(p) * (1 - t) : 0) + own(p) * t + 0.004 * beast.frame.tall * smooth(0.12, 0.02, v);
}

function legs(beast: Beast): void {
  const { frame, dna } = beast;
  const { at, tall, deep, fourLegs, half } = frame;
  const stout = dna.body.legs;
  const zone = beast.shortCoat;
  // Dark stockings on hoofed animals, a pale inside on the others.
  const look = (w: Weights, { p, v, out }: HidePoint, side: number): { w: Weights; edge: number; shade: number } => {
    const inside = smooth(0.1, -0.8, out[0] * side);
    return { w, edge: inside * 0.6 * smooth(tall * 0.12, tall * 0.4, p[1]) * smooth(0.12, 0.4, v), shade: lerp(1, 0.7, inside * smooth(tall * 0.2, tall - deep, p[1])) };
  };
  for (const side of SIDES) {
    const sign = signOf(side);
    const hind = ['Thigh', 'Shin', 'Hock', 'HindPaw'].map((name) => at(`${side}${name}`));
    const [hip, knee, hock, paw] = hind as [Vec3, Vec3, Vec3, Vec3];
    const total = hind.slice(1).reduce((sum, p, i) => sum + length(sub(p, hind[i]!)), 0);
    const kneeAt = length(sub(knee, hip)) / total;
    const hockAt = kneeAt + length(sub(hock, knee)) / total;
    beast.hide({ zone, cols: 24, rows: 40, facing: [0, 0, 1] }, (p, v) => blended(beast, beast.legs, p, v, 0.2), wayThrough(hind), (v) => tall * stout * lerp(0.17, 0.062, smooth(0, kneeAt + 0.16, v)) + half * 0.1 * smooth(0.2, 0, v), (point) =>
      look([['Hips', smooth(0.12, -0.1, point.v) * 0.5], ...chain(point.v, [[`${side}Thigh`, -0.1], [`${side}Shin`, kneeAt], [`${side}Hock`, hockAt], [`${side}HindPaw`, 1]])], point, sign));
    foot(beast, paw, `${side}HindPaw`);
    if (!fourLegs) continue;
    const front = ['UpperArm', 'ForeArm', 'Carpus', 'FrontPaw'].map((name) => at(`${side}${name}`));
    const whole = front.slice(1).reduce((sum, p, i) => sum + length(sub(p, front[i]!)), 0);
    const elbow = length(sub(front[1]!, front[0]!)) / whole;
    const carpus = elbow + length(sub(front[2]!, front[1]!)) / whole;
    beast.hide({ zone, cols: 24, rows: 36, facing: [0, 0, 1] }, (p, v) => blended(beast, beast.legs, p, v, 0.2), wayThrough(front), (v) => tall * stout * lerp(0.135, 0.06, smooth(0, elbow + 0.14, v)), (point) =>
      look([[`${side}Scapula`, smooth(0.12, -0.1, point.v) * 0.4], ...chain(point.v, [[`${side}UpperArm`, -0.1], [`${side}ForeArm`, elbow], [`${side}Carpus`, carpus], [`${side}FrontPaw`, 1]])], point, sign));
    foot(beast, front[3]!, `${side}FrontPaw`);
  }
}

/** A round lump of anything, `half` its size, moved by one bone. */
export function lump(beast: Beast, zone: Zone, c: Vec3, half: Vec3, bone: string, cols = 12, rows = 8, shade = 0.95): void {
  beast.draft.grid({ zone, cols: beast.count(cols, 5), rows: beast.count(rows, 3), closed: true, inside: c }, (u, v) => {
    const [a, b] = [u * Math.PI * 2, v * Math.PI];
    return { p: [c[0] + Math.sin(a) * Math.sin(b) * half[0], c[1] - Math.cos(b) * half[1], c[2] + Math.cos(a) * Math.sin(b) * half[2]], w: [[bone, 1]], shade };
  });
}

/** A cone from root to tip, a little bent: claws, fangs, thorns. */
export function spike(beast: Beast, zone: 'horn' | 'eye' | 'fur', root: Vec3, tip: Vec3, thick: number, w: Weights, bow: Vec3 = [0, 0, 0], cols = 7, rows = 4): void {
  const way = sub(tip, root);
  const [side, up] = basis(way);
  beast.draft.grid({ zone, cols: beast.count(cols, 4), rows: beast.count(rows, 2), closed: true, inside: mix3(root, tip, 0.3) }, (u, v) => {
    const c = add(mix3(root, tip, v), [bow[0] * Math.sin(v * Math.PI), bow[1] * Math.sin(v * Math.PI), bow[2] * Math.sin(v * Math.PI)]);
    const r = thick * (1 - v) ** 0.8;
    const a = u * Math.PI * 2;
    return { p: [0, 1, 2].map((k) => c[k]! + side[k]! * Math.cos(a) * r + up[k]! * Math.sin(a) * r) as unknown as Vec3, w, shade: lerp(0.7, 1, v), edge: 0 };
  });
}

export function basis(way: Vec3): [Vec3, Vec3] {
  const l = length(way) || 1;
  const w: Vec3 = [way[0] / l, way[1] / l, way[2] / l];
  const helper: Vec3 = Math.abs(w[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
  const side: Vec3 = [w[1] * helper[2] - w[2] * helper[1], w[2] * helper[0] - w[0] * helper[2], w[0] * helper[1] - w[1] * helper[0]];
  const s = length(side) || 1;
  const n: Vec3 = [side[0] / s, side[1] / s, side[2] / s];
  return [n, [w[1] * n[2] - w[2] * n[1], w[2] * n[0] - w[0] * n[2], w[0] * n[1] - w[1] * n[0]]];
}

/** What stands on the ground: a hoof, a paw with claws, or talons. */
function foot(beast: Beast, paw: Vec3, bone: string): void {
  const { frame, dna } = beast;
  const { tall } = frame;
  const k = tall * clamp(0.6 + dna.body.legs * 0.4, 0.8, 1.35);
  const { foot: kind } = dna.form;
  if (kind === 'hoof') {
    beast.draft.grid({ zone: 'skin', cols: beast.count(14, 6), rows: beast.count(6, 3), closed: true, inside: [paw[0], paw[1] * 0.5, paw[2]] }, (u, v) => {
      const a = u * Math.PI * 2;
      const r = v > 0.9 ? 0 : lerp(0.024, 0.038, 1 - Math.min(1, (0.9 - v) / 0.75)) * k;
      const y = paw[1] * lerp(1.12, 0, Math.min(1, v / 0.8));
      return { p: [paw[0] + Math.sin(a) * r, y, paw[2] + Math.cos(a) * r * 1.15 + (paw[1] - y) * 0.45], w: [[bone, 1]], shade: 0.9 };
    });
    return;
  }
  const claw = kind === 'claw';
  const zone = beast.shortCoat;
  const wide = (claw ? 0.04 : 0.05) * k;
  lump(beast, zone, [paw[0], paw[1] * 0.72, paw[2] + 0.018 * k], [wide, paw[1] * 0.72, wide * 1.25], bone, 14, 8, 0.9);
  if (beast.far) return;
  for (const x of claw ? [-1, 0, 1] : [-1.1, -0.4, 0.4, 1.1]) {
    const ahead = paw[2] + (0.062 - Math.abs(x) * 0.012) * k;
    const at: Vec3 = [paw[0] + x * wide * (claw ? 0.85 : 0.62), paw[1] * 0.42, ahead];
    lump(beast, zone, at, [wide * 0.36, paw[1] * 0.42, wide * (claw ? 0.95 : 0.62)], bone, 9, 6, 0.86);
    if (beast.near || claw) spike(beast, 'horn', add(at, [0, paw[1] * 0.1, wide * 0.42]), add(at, [x * wide * 0.1, -paw[1] * 0.36, wide * (claw ? 1.75 : 1.05)]), wide * (claw ? 0.24 : 0.13), [[bone, 1]], [0, paw[1] * 0.12, 0]);
  }
}

export function buildBody(beast: Beast): void {
  trunk(beast);
  neck(beast);
  legs(beast);
}
