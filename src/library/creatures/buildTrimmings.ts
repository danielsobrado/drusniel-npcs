import { tube, type Weights } from '../body/MeshDraft';
import { SIDES, signOf, type Side } from '../rig/Frame';
import { add, along, clamp, cross, lerp, mix3, normalize, profile, scale, smooth, sub, type Vec3 } from '../vec';
import { Beast, wayThrough } from './Beast';
import { spike, trunkWeights } from './buildBody';
import { TAIL_BONES } from './creatureRig';

function tailWeights(v: number): Weights {
  const x = v * TAIL_BONES.length - 0.5;
  const i = clamp(Math.floor(x), 0, TAIL_BONES.length - 1);
  const next = Math.min(TAIL_BONES.length - 1, i + 1);
  const t = clamp(x - i);
  return [[TAIL_BONES[i]!, 1 - t], [TAIL_BONES[next]!, next === i ? 0 : t]];
}

const TAILS = {
  bushy: [[0, 0.6], [0.15, 0.62], [0.5, 1], [0.8, 0.86], [1, 0.2]],
  tuft: [[0, 1], [0.6, 0.62], [0.78, 0.6], [0.88, 1.5], [1, 0.3]],
  hair: [[0, 0.5], [0.12, 0.62], [0.4, 0.95], [0.75, 0.9], [1, 0.12]],
  spade: [[0, 1.05], [0.3, 0.7], [0.7, 0.32], [1, 0.1]]
} as const;

function tail(beast: Beast): void {
  const { frame, dna } = beast;
  const { tall, deep, at, tailTip } = frame;
  const { tail: kind, coat } = dna.form;
  const root = add(at('Tail1'), [0, -deep * 0.07, deep * 0.3]);
  const path = wayThrough([root, at('Tail1'), at('Tail3'), at('Tail5'), tailTip]);
  const width = profile(TAILS[kind]);
  const thick = (coat === 'scale' ? deep * 0.3 : Math.min(tall * 0.105, dna.body.tail * tall * 0.36)) * dna.body.tailThick;
  const strands = kind === 'hair' || kind === 'bushy' ? thick * 0.12 : 0;
  tube(beast.draft, { zone: coat === 'scale' ? 'scale' : kind === 'hair' ? 'hair' : 'fur', cols: beast.count(18, 6), rows: beast.count(30, 6), facing: [0, 1, 0], caps: ['open', 'round'], swell: (angle, v) => strands * Math.sin(angle * 7 + v * 9) * smooth(0.1, 0.4, v) }, (v) => {
    const r = Math.max(0.004 * tall, thick * width(v)[0]!);
    return { c: path(v), front: r, side: r * (coat === 'scale' ? 0.86 : 0.94), w: tailWeights(v), shade: 0.95, edge: kind === 'bushy' ? smooth(0.86, 0.98, v) * 0.8 : 0 };
  });
  if (kind !== 'spade') return;
  // A leaf of skin at the very end.
  const [end, before] = [path(1), path(0.9)];
  const back = normalize(sub(end, before));
  const long = tall * 0.2 * (0.6 + dna.body.tailThick * 0.6);
  beast.draft.grid({ zone: 'membrane', cols: beast.count(10, 4), rows: beast.count(10, 4), closed: true, inside: along(end, back, long * 0.3) }, (u, v) => {
    const a = u * Math.PI * 2;
    const half = Math.sin(Math.PI * v ** 0.65) * long * 0.42;
    const c = along(end, back, lerp(-0.25, 1, v) * long);
    return { p: add(c, [Math.sin(a) * half, Math.cos(a) * long * 0.05 * Math.sin(Math.PI * v), 0]), w: [[TAIL_BONES[TAIL_BONES.length - 1]!, 1]], shade: 0.9 };
  });
}

/** The line of the back from the nape to the end of the tail, with the bones that move it. */
function ridge(beast: Beast): (v: number) => { p: Vec3; out: Vec3; w: Weights } {
  const { frame, dna } = beast;
  const { at, long, tall, deep } = frame;
  const neckEnd = 0.28;
  const trunkEnd = 0.64;
  const tailPath = wayThrough([at('Tail1'), at('Tail3'), at('Tail5'), frame.tailTip]);
  return (v) => {
    if (v < neckEnd) {
      const t = 1 - v / neckEnd;
      const c = mix3(at('Neck'), at('Head'), t * 0.94);
      const way = normalize(sub(at('Head'), at('Neck')));
      const out = normalize(cross(way, [1, 0, 0]));
      const up: Vec3 = out[1] < 0 ? scale(out, -1) : out;
      const p = Beast.cast(beast.neck, c, up, deep);
      return { p, out: up, w: [['Chest', smooth(0.2, 0, t)], ['Neck', smooth(0, 0.2, t) * smooth(0.7, 0.4, t)], ['Neck1', smooth(0.4, 0.7, t)]] };
    }
    if (v < trunkEnd) {
      const z = lerp(long * 0.36, -long * 0.42, (v - neckEnd) / (trunkEnd - neckEnd));
      return { p: Beast.cast(beast.trunk, [0, tall - deep * 0.45, z], [0, 1, 0], deep * 1.3), out: [0, 1, 0], w: trunkWeights(beast, z) };
    }
    const t = (v - trunkEnd) / (1 - trunkEnd);
    const c = tailPath(t);
    const way = normalize(sub(tailPath(Math.min(1, t + 0.03)), tailPath(Math.max(0, t - 0.03))));
    const up = normalize(cross([1, 0, 0], way));
    const out: Vec3 = up[1] < 0 ? scale(up, -1) : up;
    const r = deep * 0.3 * dna.body.tailThick * profile(TAILS[dna.form.tail])(t)[0]!;
    return { p: along(c, out, r * 0.9), out, w: tailWeights(t) };
  };
}

/** Thorns down the back, tallest between the shoulders. */
function spikes(beast: Beast): void {
  const size = beast.dna.features.spikes;
  if (size < 0.05) return;
  const along_ = ridge(beast);
  const count = beast.count(30, 8);
  for (let i = 0; i < count; i += 1) {
    const v = lerp(0.03, 0.96, (i + 0.5) / count);
    const { p, out, w } = along_(v);
    const tall = beast.frame.tall * 0.11 * size * (0.45 + Math.exp(-(((v - 0.26) / 0.2) ** 2))) * (i % 2 ? 0.86 : 1) * smooth(1, 0.8, v);
    spike(beast, 'horn', along(p, out, -tall * 0.15), add(along(p, out, tall), [0, 0, -tall * 0.55]), tall * 0.24, w, [0, 0, 0], 6, 3);
  }
}

/** One strand of coarse hair, flat and pointed. */
function strand(beast: Beast, zone: 'hair' | 'fur', points: readonly Vec3[], wide: number, thick: number, facing: Vec3, w: (v: number) => Weights, shade = 0.68): void {
  const path = wayThrough(points);
  tube(beast.draft, { zone, cols: beast.count(5, 4), rows: beast.count(6, 3), facing, caps: ['round', 'round'] }, (v) => {
    const size = Math.sin(Math.PI * lerp(0.36, 1, v ** 0.8)) + 0.02;
    return { c: path(v), front: thick * size, side: wide * size, w: w(v), shade: lerp(shade, 1, smooth(0, 0.35, v)) };
  });
}

function mane(beast: Beast): void {
  const { dna, frame } = beast;
  const { mane: size } = dna.features;
  if (size < 0.05) return;
  const { tall, at, deep } = frame;
  const random = beast.random('mane');
  const line = ridge(beast);
  const kind = dna.form.mane;
  if (kind === 'ruff') {
    // Tufts all round the neck that lie back like tiles.
    const rings = beast.count(9, 3);
    const each = beast.count(26, 8);
    for (let r = 0; r < rings; r += 1) for (let i = 0; i < each; i += 1) {
      const t = lerp(0.86, 0.02, r / Math.max(1, rings - 1));
      const angle = ((i + (r % 2) * 0.5) / each) * Math.PI * 2;
      const way = normalize(sub(at('Head'), at('Neck')));
      const up = normalize(sub([0, 1, 0], scale(way, way[1])));
      const side = cross(up, way);
      const out = add(scale(up, Math.cos(angle)), scale(side, Math.sin(angle)));
      const p = Beast.cast(beast.neck, mix3(at('Neck'), at('Head'), t), out, deep);
      const long = tall * 0.24 * size * random.between(0.6, 1.3);
      const tip = add(add(along(p, way, -long), scale(out, long * 0.2)), scale(cross(way, out), random.around(0, 0.3) * long));
      const w: Weights = [['Chest', smooth(0.25, 0, t)], ['Neck', smooth(0, 0.25, t) * smooth(0.75, 0.4, t)], ['Neck1', smooth(0.4, 0.75, t)]];
      strand(beast, 'fur', [along(p, out, -tall * 0.012), along(mix3(p, tip, 0.5), out, long * 0.08), tip], tall * 0.017 * (0.6 + size), tall * 0.005, out, () => w, random.between(0.88, 1));
    }
    return;
  }
  const count = beast.count(kind === 'fall' ? 34 : 64, 10);
  for (let i = 0; i < count; i += 1) {
    const share = (i + 0.5) / count;
    const v = lerp(0.015, kind === 'fall' ? 0.27 : 0.56, share);
    const { p, out, w } = line(v);
    const spread = random.around(0, 0.8);
    if (kind === 'bristle') {
      const long = tall * 0.17 * size * (0.4 + Math.sin(Math.PI * clamp(share * 1.1 + 0.1)) * 0.8) * random.between(0.8, 1.15);
      const tip = add(along(p, out, long), [spread * long * 0.5, 0, -long * 0.7]);
      strand(beast, 'hair', [along(p, out, -tall * 0.02), along(mix3(p, tip, 0.55), out, long * 0.12), tip], tall * 0.012, tall * 0.021 * (0.6 + size), [1, 0, 0], () => w);
      continue;
    }
    // A mane falls to one side, a few locks to the other.
    const side = i % 6 === 5 ? -1 : 1;
    const long = tall * 0.26 * size * random.between(0.85, 1.15) * (0.7 + 0.3 * Math.sin(share * Math.PI));
    const over = add(along(p, out, tall * 0.014), [side * tall * 0.055, 0, 0]);
    strand(beast, 'hair', [along(p, out, -tall * 0.015), over, add(over, [side * tall * 0.035, -long * 0.55, spread * tall * 0.02]), add(over, [side * tall * 0.03, -long, spread * tall * 0.05])], tall * 0.032, tall * 0.011, [1, 0, 0], () => w);
  }
  if (kind !== 'fall') return;
  // The forelock.
  strand(beast, 'hair', [frame.onHead([0, 0.17, 0]), frame.onHead([0.02, 0.2, 0.12]), frame.onHead([0.03, 0.15, 0.34])], tall * 0.03, tall * 0.01, [0, 1, 0], () => [['Head', 1]]);
}

/** A skin between two rods. Each point goes with the bones of both by how near it is. */
function web(beast: Beast, first: (v: number) => { p: Vec3; w: Weights }, second: (v: number) => { p: Vec3; w: Weights }, sag: number): void {
  for (const face of [1, -1]) {
    const above: Vec3 = [0, face * 4 * beast.frame.tall, 0];
    beast.draft.grid({ zone: 'membrane', cols: beast.count(12, 4), rows: beast.count(16, 4), inside: scale(above, -1) }, (u, v) => {
      const [a, b] = [first(v), second(v)];
      // The free edge is drawn in between the fingers, as sailcloth is between its ropes.
      const inward = Math.sin(Math.PI * u) * 0.2 * smooth(0.35, 1, v);
      const [c, d] = [first(v * (1 - inward)), second(v * (1 - inward))];
      const p = mix3(c.p, d.p, u);
      const w = [...a.w.map(([bone, share]) => [bone, share * (1 - u)] as const), ...b.w.map(([bone, share]) => [bone, share * u] as const)];
      return { p: add(p, [0, -sag * Math.sin(Math.PI * u) * v + face * 0.0025 * beast.frame.tall, 0]), w, shade: lerp(0.8, 1, v), edge: v > 0.96 ? 1 : 0, flush: Math.abs(u - 0.5) * 2 };
    });
  }
}

function wing(beast: Beast, side: Side): void {
  const { frame } = beast;
  const { at, tips, tall, deep, long, half } = frame;
  const sign = signOf(side);
  const span = beast.dna.body.wings * tall;
  const bone = (name: string): string => `${side}Wing${name}`;
  const [shoulder, elbow, wrist] = [at(bone('Arm')), at(bone('ForeArm')), at(bone('Hand'))];
  const inside: Vec3 = [half * 0.3 * sign, shoulder[1] - deep * 0.06, shoulder[2]];
  const arm = wayThrough([inside, shoulder, elbow, wrist]);
  tube(beast.draft, { zone: 'scale', cols: beast.count(14, 6), rows: beast.count(26, 6), facing: [0, 1, 0], caps: ['open', 'round'] }, (v) => ({
    c: arm(v), front: span * lerp(0.05, 0.02, smooth(0, 0.8, v)), side: span * lerp(0.055, 0.022, smooth(0, 0.8, v)),
    w: [['Chest', smooth(0.2, 0.05, v)], [bone('Arm'), smooth(0.05, 0.2, v) * smooth(0.56, 0.46, v)], [bone('ForeArm'), smooth(0.46, 0.56, v) * smooth(1, 0.93, v)], [bone('Hand'), smooth(0.93, 1, v)]]
  }));
  const finger = (n: number) => (v: number): { p: Vec3; w: Weights } => {
    const tip = tips[side][n - 1]!;
    const bend = smooth(0.38, 0.58, v);
    return { p: add(mix3(wrist, tip, v), [0, Math.sin(v * Math.PI) * span * 0.025, 0]), w: [[bone(`${n}a`), 1 - bend], [bone(`${n}b`), bend]] };
  };
  for (const n of [1, 2, 3]) {
    const way = finger(n);
    tube(beast.draft, { zone: 'scale', cols: beast.count(8, 4), rows: beast.count(16, 4), facing: [0, 1, 0], caps: ['round', 'round'] }, (v) => ({ c: way(v).p, front: span * 0.014 * (1 - v * 0.8), side: span * 0.014 * (1 - v * 0.8), w: way(v).w }));
  }
  // Skin from the body to the arm and out between the fingers.
  const flank = (v: number): { p: Vec3; w: Weights } => {
    const z = lerp(shoulder[2] - long * 0.02, -long * 0.3, v);
    return { p: Beast.cast(beast.trunk, [0, tall - deep * 0.4, z], normalize([sign, 0.42, 0]), half * 2), w: trunkWeights(beast, z) };
  };
  const trailing = finger(3);
  web(beast, finger(1), finger(2), span * 0.03);
  web(beast, finger(2), finger(3), span * 0.035);
  panel(beast, side, (v) => ({ p: mix3(elbow, wrist, v), w: [[bone('ForeArm'), 1 - v * 0.5], [bone('Hand'), v * 0.5]] }), trailing, flank, shoulder, elbow);
  spike(beast, 'horn', wrist, add(wrist, [0.02 * span * sign, 0.05 * span, 0.09 * span]), span * 0.016, [[bone('Hand'), 1]], [0, span * 0.012, 0]);
}

/** The broad sail behind the arm: its front edge runs from shoulder over elbow to wrist, its back edge from the hip to the last finger. */
function panel(beast: Beast, side: Side, fore: (v: number) => { p: Vec3; w: Weights }, trailing: (v: number) => { p: Vec3; w: Weights }, flank: (v: number) => { p: Vec3; w: Weights }, shoulder: Vec3, elbow: Vec3): void {
  const upper = (u: number): { p: Vec3; w: Weights } => (u < 0.44 ? { p: mix3(shoulder, elbow, u / 0.44), w: [['Chest', smooth(0.2, 0, u)], [`${side}WingArm`, smooth(0, 0.2, u)]] } : fore((u - 0.44) / 0.56));
  for (const face of [1, -1]) {
    beast.draft.grid({ zone: 'membrane', cols: beast.count(22, 6), rows: beast.count(16, 4), inside: [0, -face * 4 * beast.frame.tall, 0] }, (u, v) => {
      const [front, near, far] = [upper(u), flank(v), trailing(v)];
      const base = upper(0).p;
      const wristAt = upper(1).p;
      // Coons patch between front edge, flank and finger, its back edge free and drawn in.
      const back = mix3(flank(1).p, trailing(1).p, u);
      const hollow = Math.sin(Math.PI * u) * 0.24;
      const sides = mix3(near.p, far.p, u);
      const ends = mix3(front.p, back, v);
      const corners = mix3(mix3(base, wristAt, u), mix3(flank(1).p, trailing(1).p, u), v);
      const whole = sub(add(sides, ends), corners);
      const p = mix3(whole, front.p, hollow * v * v);
      const w = [...front.w.map(([bone, share]) => [bone, share * (1 - v)] as const), ...near.w.map(([bone, share]) => [bone, share * v * (1 - u) ** 1.5] as const), ...far.w.map(([bone, share]) => [bone, share * v * (1 - (1 - u) ** 1.5)] as const)];
      return { p: add(p, [0, face * 0.0025 * beast.frame.tall - Math.sin(Math.PI * u) * v * 0.05 * beast.frame.tall, 0]), w: merged(w), shade: lerp(0.78, 1, v), edge: v > 0.96 ? 1 : 0, flush: Math.abs(u - 0.5) * 2 };
    });
  }
}

const merged = (weights: Weights): Weights => {
  const sums = new Map<string, number>();
  for (const [bone, share] of weights) sums.set(bone, (sums.get(bone) ?? 0) + share);
  return [...sums];
};

export function buildTrimmings(beast: Beast): void {
  tail(beast);
  mane(beast);
  spikes(beast);
  if (beast.dna.body.wings > 0.05) for (const side of SIDES) wing(beast, side);
}
