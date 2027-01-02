import type { Figure } from '../body/Figure';
import { buildHands } from '../body/hands';
import { armTube } from '../body/limbs';
import { sheet, type Weights, type Zone } from '../body/MeshDraft';
import type { NpcWear } from '../catalog';
import { join } from '../body/fields';
import { ARM_AXIS, SIDES, jointOf } from '../rig/Frame';
import { add, along, clamp, length, lerp, mix3, normalize, smooth, sub, type Vec3 } from '../vec';
import art from '../../config/appearance.generated.json';
import { mend } from './tailoring';
import { Cover, band, drawCover } from './Cover';
import { lump, rod, strap } from './shapes';
import { armRadius } from '../body/limbs';
import { overBones, shareBones, sleeveNear } from './armhole';

/** A flat piece of cloth that lies on the trunk between two angles, from one height to another. */
function panel(figure: Figure, cover: Cover, zone: Zone, middle: number, half: (t: number) => number, from: number, to: number, lift = 0.008): void {
  const style = figure.dna.appearance;
  const k = figure.frame.wide;
  const split = style && figure.dna.wear.over === 'tabard' && zone === 'second';
  const cols = figure.count(14,4);
  const vent = (v: number) => split ? art.cloth.vent*smooth(0.38,0,v) : 0;
  const depth = (y: number) => (lift - (style && figure.dna.wear.waist !== 'none'
    ? art.cloth.clearance*Math.exp(-(((y-cover.y(0.23))/0.048)**2)) : 0))*k;
  const hem = (u: number) => from + (style ? art.cloth.hemBias*k*(style.bias*(2*u-1)+Math.abs(2*u-1)**6) : 0);
  for (const sign of split ? [-1,1] : [0]) {
    sheet(figure.draft,{zone,cols:split ? Math.max(1,Math.floor(cols/2)-1) : cols, rows:figure.count(32,5)},(u,v,out) => {
      const side = sign < 0 ? 1-u : u;
      const offset = split ? sign*lerp(vent(v),half(v),side) : (2*u-1)*half(v);
      const angle = middle + offset;
      const y = lerp(hem(0.5+offset/(2*half(v))),to,v);
      const p = cover.onSurface(y,angle,depth(y)+out*0.004*k);
      const rim = v < 0.06 || u < 0.09 || u > 0.91;
      // An apron is of plainer cloth than the shirt under it.
      return { p, w:cover.weights(y,angle), shade:zone === 'linen' ? 0.8 : 0.97, edge:rim ? 1 : 0 };
    });
  }
  if (style) cover.addPanel((y,angle) => {
    const delta = Math.atan2(Math.sin(angle-middle),Math.cos(angle-middle));
    const v = Math.max(0,Math.min(1,(y-from)/(to-from)));
    const width = half(v);
    if (Math.abs(delta)>width || Math.abs(delta)<vent(v) || y>to || y<hem(0.5+delta/(2*width))) return 0;
    return depth(y)+0.004*k;
  });
}

interface Shoulders {
  readonly zone: Zone;
  /** Share of the trunk it reaches down to before and behind, and share of the arm beside. */
  readonly low: number;
  readonly arm: number;
  /** How thick it is, and how deep its tufts. */
  readonly thick: number;
  readonly lumps?: number;
}

/** That of a cape or a hood. */
const COLLAR: Shoulders = { zone: 'second', low: 0.77, arm: 0.2, thick: 0.022 };

/** What lies over the shoulders, from the neck down: the collar of a cape, a shawl, a fur. It rests on trunk and sleeves as on one body. */
function shoulders(figure: Figure, cover: Cover, { zone, low, arm: reach, thick, lumps = 0 }: Shoulders): void {
  const { frame, torso, draft } = figure;
  const k = frame.wide;
  const seed = figure.dna.seed * 13;
  const hooded = figure.dna.wear.head === 'hood';
  // Plates stand out farther than the cloth and mail the shape of a garment is known by.
  const plate = figure.dna.wear.top === 'plate' ? 0.022 : 0;
  const middle: Vec3 = [0, torso.y(0.7), torso.ring(0.8).c[2]];
  // The sleeves of a shirt are wider than its trunk.
  const sleeve = sleeveNear(figure, Math.max(cover.cut.ease, 0.016) * k);
  const upperArm = armRadius(figure)(reach);
  const last = figure.count(18, 6);
  const way = (p: Vec3): Vec3 => normalize(sub(p, middle));
  draft.grid({ zone, cols: figure.count(50, 14), rows: last, closed: true }, (u, v) => {
    const angle = u * Math.PI * 2;
    const row = Math.round(v * last);
    const inner = row === 0 || row === last;
    // 0 at the neck, 1 at the hem. At the neck it turns in under the skin, so that no slit shows.
    const t = row === last ? -0.12 : clamp((last - 1 - row) / (last - 2));
    const side = Math.sin(angle) >= 0 ? 'Left' : 'Right';
    const arm = along(jointOf(frame, `${side}Arm`), ARM_AXIS[side], reach * frame.armLength);
    const hem = mix3(cover.at(torso.y(low), angle), arm, Math.sin(angle) ** 2);
    // Under a hood it closes round the neck, whatever the neckline beneath.
    const neck = cover.at(hooded ? torso.y(0.955) : cover.collar(angle), angle);
    const toward = normalize(mix3(way(neck), way(hem), t));
    const fold = figure.far ? 0 : lumps ? lumps * (Math.sin(angle * 17 + row * 1.9 + seed) + Math.sin(angle * 11 - row * 2.7)) : 0.005 * Math.sin(angle * 9 + seed) * t;
    const off = (row === last ? -0.012 : row === 0 ? 0.002 : plate + thick * (0.65 + 0.35 * Math.sin(Math.PI * t) + 0.3 * t) * smooth(-0.15, 0.3, t) + 0.004 + fold) * k;
    // Behind a bent neck the way out runs along the cloth and never leaves it, so it has an end.
    const reached = lerp(length(sub(neck, middle)), length(sub(hem, middle)), t);
    // The way ends inside the arm, and a strong one is thicker than the slack.
    const limit = 1.15 * reached + 0.9 * upperArm * Math.abs(Math.sin(angle)) * t;
    let r = reached;
    let p = along(middle, toward, r);
    for (let i = 0; i < 24; i += 1) {
      r = clamp(r + 0.7 * (off - join(cover.near(p).d, sleeve(p).d, 0.06 * k)), 0, limit + Math.max(off, 0));
      p = along(middle, toward, r);
    }
    return { p, w: overBones(figure, torso.yoke(Math.min(0.96, torso.share(p[1])), angle), cover.near(p).d, sleeve(p)), shade: inner ? 0.4 : lerp(0.82, 1, t), edge: row === 1 || row === 2 ? 1 : 0 };
  });
}

/** Weights of the cloth that hangs down the back. */
function capeWeights(figure: Figure, y: number): Weights {
  const { torso } = figure;
  const share = torso.share(y);
  const top = smooth(0.72, 0.93, share);
  const first = smooth(0.12, 0.5, share);
  const low = smooth(-0.1, -0.6, share);
  return [['Spine2', top], ['Cape1', (1 - top) * first], ['Cape2', (1 - top) * (1 - first) * (1 - low)], ['Cape3', (1 - top) * low]];
}

/** Share of a cape's length that lies on the shoulders. */
const LAID = 0.26;

function cape(figure: Figure, cover: Cover): void {
  const { frame, torso, draft } = figure;
  const seed = figure.dna.seed * 13;
  const style = figure.dna.appearance;
  const extra = style ? art.construction[style.culture][1]! : 0;
  const k = frame.wide;
  const bottom = style ? Math.max(frame.ankle,cover.below(0.78)-extra) : cover.below(0.78);
  const from = torso.y(0.74);
  const sleeve = sleeveNear(figure, cover.cut.ease * k);
  // It hangs straight from the shoulder blades, clear of everything below them.
  const hips = cover.below(0.1);
  const wide = Math.max(0.235 * k * figure.dna.body.shoulders, Math.abs(cover.at(hips, Math.PI / 2)[0]) * 0.98);
  const back = Math.min(cover.at(hips, Math.PI)[2], cover.at(from, Math.PI)[2]) - 0.022 * k;
  // It lies close, and its own collar, fur or a shawl hides its edge.
  const off = 0.004 * k;
  // `laid` is how far it is drawn down on them, 0 to 1.
  const clear = (p: Vec3, laid: number): Vec3 => {
    for (let i = 0; i < 6; i += 1) {
      const [trunk, arm] = [cover.near(p), sleeve(p)];
      // Between trunk and sleeve it follows both, or it tears where they meet.
      const part = smooth(-0.05 * k, 0.05 * k, arm.d - trunk.d);
      const n = normalize(mix3(arm.n, trunk.n, part));
      const d = Math.min(trunk.d, arm.d);
      if (d < off || laid > 0) p = along(p, n, (off - d) * 0.6 * (d < off ? 1 : laid));
    }
    return p;
  };
  const neckline = (across: number): number => torso.y(0.975 - 0.05 * Math.abs(across) ** 3);
  const hang = (across: number, t: number): Vec3 => {
    const angle = across * 1.3;
    // Folds gather at the shoulders and open on the way down.
    const fold = figure.far ? 0 : (Math.sin(across * 11 + Math.sin(across * 3 + seed)) * 0.036 + Math.sin(across * 5 - seed) * 0.014) * smooth(-0.1, 0.7, t) * k;
    const hem = style ? art.cloth.hemBias*style.bias*across*t : 0;
    return [Math.sin(angle) * wide * (1 + 0.24 * t), lerp(from, bottom + hem, t), back * lerp(0.35, 1, Math.cos(angle)) - 0.07 * t * k + fold];
  };
  sheet(draft, { zone: 'second', cols: figure.count(32, 9), rows: figure.count(22, 8) }, (u, v, out) => {
    const across = (u - 0.5) * 2;
    // The shoulders, where it turns most, get more of the rows than their share.
    const r = 1 - v;
    const t = r < 0.4 ? (r / 0.4) * LAID : lerp(LAID, 1, (r - 0.4) / 0.6);
    if (t >= LAID) {
      const p = hang(across, (t - LAID) / (1 - LAID));
      const fold = figure.far ? 0 : Math.sin(across * 11 + Math.sin(across * 3 + seed)) * smooth(0.1, 0.8, t);
      return { p: [p[0], p[1], p[2] - out * 0.004], w: capeWeights(figure, p[1]), shade: 0.9 + 0.16 * Math.min(0, -fold), edge: v < 0.05 ? 1 : 0 };
    }
    // From the nape round the neck to the clasp, and from there over the shoulders to the back.
    const neck = cover.at(neckline(across), Math.PI - across * 2.95, off * 0.9);
    const s = t / LAID;
    const p = mix3(neck, hang(across, 0), s);
    const laid = clear([p[0], p[1] + 0.012 * k * Math.sin(Math.PI * s) * Math.abs(across), p[2]], smooth(0, 0.2, s) * smooth(0.95, 0.5, s));
    return { p: [laid[0], laid[1] + out * 0.004, laid[2]], w: shareBones(figure, capeWeights(figure, laid[1]), sleeve(laid)), shade: lerp(0.8, 0.95, smooth(0, 0.3, s)), edge: 0 };
  });
  if (figure.dna.wear.over === 'mantle' || figure.dna.wear.over === 'shawl') return;
  shoulders(figure, cover, COLLAR);
  if (figure.far) return;
  const clasp = cover.at(torso.y(0.925), 0, 0.014 * k);
  lump(figure, { zone: 'metal', c: clasp, up: [0, 0, 1], facing: [0, 1, 0], half: [0.02 * k, 0.009, 0.02 * k], square: 2, w: [['Spine2', 1]], cols: 12, rows: 2 });
}

const BACK: Weights = [['Spine2', 0.7], ['Spine1', 0.3]];
const strapsOf = (sign: number): readonly (readonly [number, number])[] => [[Math.PI - 0.55, 0.84], [2.3, 0.925], [1.62, 0.955], [1.05, 0.925], [0.72, 0.82], [0.8, 0.66], [1.5, 0.52], [2.3, 0.46], [2.6, 0.46]].map(([angle, share]) => [angle! * sign, share!] as const);

const BACKS: Readonly<Record<NpcWear['back'], (figure: Figure, cover: Cover) => void>> = {
  none: () => undefined,
  cape,
  backpack: (figure, cover) => {
    const k = figure.frame.wide;
    const c = add(cover.at(cover.y(0.64), Math.PI), [0, 0, -0.085 * k]);
    lump(figure, { zone: 'leather', c, half: [0.14 * k, 0.185 * k, 0.085 * k], w: BACK, cols: 24, rows: 8, form: (v) => 1 - v * 0.08 });
    lump(figure, { zone: 'leather', c: add(c, [0, 0.15 * k, -0.012 * k]), half: [0.148 * k, 0.055 * k, 0.094 * k], w: BACK, cols: 24, rows: 3, shade: 0.8 });
    lump(figure, { zone: 'second', c: add(c, [0, 0.235 * k, 0.01 * k]), up: [1, 0, 0], facing: [0, 1, 0], half: [0.058 * k, 0.185 * k, 0.058 * k], square: 2, w: BACK, cols: 14, rows: 8 });
    if (figure.far) return;
    for (const x of [-0.07, 0.07]) {
      rod(figure, 'dark', [add(c, [x * k, 0.2 * k, -0.092 * k]), add(c, [x * k, 0.02 * k, -0.1 * k]), add(c, [x * k, -0.12 * k, -0.092 * k])], 0.011 * k, BACK, { flat: 0.35, facing: [1, 0, 0], cols: 6 });
      lump(figure, { zone: 'metal', c: add(c, [x * k, 0.045 * k, -0.103 * k]), half: [0.015 * k, 0.013 * k, 0.005 * k], w: BACK, cols: 8, rows: 2 });
    }
    for (const sign of [1, -1]) strap(figure, cover, 'leather', strapsOf(sign), 0.034);
  },
  sack: (figure, cover) => {
    const k = figure.frame.wide;
    const c = add(cover.at(cover.y(0.62), Math.PI), [-0.02 * k, 0, -0.1 * k]);
    lump(figure, { zone: 'linen', c, up: [0.16, 0.98, 0.05], half: [0.155 * k, 0.22 * k, 0.115 * k], square: 2.3, w: BACK, cols: 24, rows: 14, form: (v) => lerp(1, 0.36, smooth(0.5, 0.95, v)) * (1 + 0.03 * Math.sin(v * 21)) });
    rod(figure, 'leather', [add(c, [0.04 * k, 0.17 * k, 0]), add(c, [0.09 * k, 0.24 * k, 0.05 * k])], 0.02 * k, BACK);
    strap(figure, cover, 'leather', [[Math.PI - 0.3, 0.86], [2.3, 0.93], [1.62, 0.955], [0.95, 0.92], [0.4, 0.78], [-0.3, 0.56], [-1.4, 0.4], [-2.3, 0.36], [-2.9, 0.4]], 0.04);
  },
  quiver: (figure, cover) => {
    const k = figure.frame.wide;
    const up: Vec3 = [-0.34, 0.92, -0.05];
    const c = add(cover.at(cover.y(0.66), Math.PI), [0.01 * k, 0, -0.055 * k]);
    lump(figure, { zone: 'leather', c, up, half: [0.052 * k, 0.24 * k, 0.045 * k], square: 2.2, w: BACK, cols: 14, rows: 6, ends: 'hem', form: (v) => 0.84 + v * 0.22 });
    const random = figure.random('arrows');
    for (let i = 0; i < figure.count(7, 2); i += 1) {
      const root = add(c, [random.around(0, 0.018) * k + up[0] * 0.2 * k, up[1] * 0.2 * k, random.around(0, 0.014) * k]);
      const end = add(root, [up[0] * 0.17 * k, up[1] * (0.14 + random.next() * 0.03) * k, 0]);
      rod(figure, 'wood', [root, end], 0.005 * k, BACK, { cols: 5, rows: 1 });
      if (figure.near) for (const turn of [0, 1]) rod(figure, 'linen', [add(end, [up[0] * -0.06 * k, up[1] * -0.06 * k, 0]), end], 0.013 * k, BACK, { cols: 4, rows: 2, flat: 0.12, facing: turn ? [0, 0, 1] : [0.94, 0.34, 0] });
    }
    strap(figure, cover, 'leather', [[-2.5, 0.86], [-2.0, 0.93], [-1.4, 0.95], [-0.8, 0.88], [-0.2, 0.72], [0.6, 0.5], [1.5, 0.36], [2.4, 0.34], [2.9, 0.4]], 0.036);
  }
};

const OVERS: Readonly<Record<NpcWear['over'], (figure: Figure, cover: Cover) => void>> = {
  none: () => undefined,
  apron: (figure, cover) => {
    const smith = figure.dna.manner.work === 'hammer';
    const zone = smith ? 'leather' : 'linen';
    panel(figure, cover, zone, 0, (t) => lerp(0.95, 0.52, smooth(0.42, 0.62, t)), cover.below(Math.min(0.55, cover.cut.hem + 0.12)), cover.y(0.74), 0.012);
    mend(figure, cover, 0.016, cover.y(0.024));
    for (const sign of [1, -1]) strap(figure, cover, zone, [[0.42 * sign, 0.74], [0.75 * sign, 0.86], [1.4 * sign, 0.955], [2.3 * sign, 0.93], [2.9 * sign, 0.8]], 0.028);
    band(figure, cover, zone, cover.y(0.27), 0.03 * figure.frame.tall, 0.016 * figure.frame.wide);
  },
  tabard: (figure, cover) => {
    // The yoke lies over the top of both panels, at the shoulders too, where the sleeves lift them.
    const over = new Cover(figure, { ...cover.cut, zone: 'second', mail: 0, open: false, ridges: 0, hem: -0.8, top: 0.965, drop: 0.05, ease: cover.cut.ease + 0.023, folds: cover.cut.folds }, cover.belted, cover.sleeveEase);
    drawCover(figure, over, cover.y(0.84));
    for (const middle of [0, Math.PI]) panel(figure, cover, 'second', middle, (t) => lerp(0.78, 1.0, smooth(0.6, 1, t)), cover.below(0.5), cover.y(0.85), 0.014);
  },
  shawl: (figure, cover) => shoulders(figure, cover, { zone: 'second', low: 0.56, arm: 0.3, thick: 0.018 }),
  mantle: (figure, cover) => shoulders(figure, cover, { zone: 'leather', low: 0.68, arm: 0.19, thick: 0.026, lumps: 0.0035 })
};

const WAISTS: Readonly<Record<NpcWear['waist'], (figure: Figure, cover: Cover) => void>> = {
  none: () => undefined,
  belt: (figure, cover) => {
    const k = figure.frame.wide;
    const y = cover.y(0.23);
    const style = figure.dna.appearance;
    const width = style ? 0.018 + art.cuts[style.culture][3]! * 0.8 : 0.042;
    band(figure, cover, 'leather', y, width * figure.frame.tall, 0.009 * k);
    if (!figure.far) lump(figure, { zone: 'metal', c: cover.onSurface(y,0,0.013*k,true), half: [0.027 * k, 0.025 * k, 0.007 * k], w: cover.weights(y, 0), cols: 14, rows: 3 });
  },
  sash: (figure, cover) => {
    const y = cover.y(0.24);
    band(figure, cover, 'trim', y, 0.085 * figure.frame.tall, 0.01 * figure.frame.wide);
    if (!figure.far) panel(figure, cover, 'trim', 0.85, (t) => lerp(0.2, 0.13, t), cover.below(0.24), y, 0.014);
  },
  pouches: (figure, cover) => {
    WAISTS.belt(figure, cover);
    const k = figure.frame.wide;
    for (const [angle, size] of figure.far ? [] : ([[0.95, 1], [-1.15, 0.82], [2.35, 0.9]] as const)) {
      const y = cover.y(0.12);
      const c = cover.onSurface(y,angle,(figure.dna.appearance ? 0.03 : 0.024)*k*size,true);
      const facing: Vec3 = figure.dna.appearance ? cover.support(y,angle).normal : [Math.sin(angle),0,Math.cos(angle)];
      const w = cover.weights(y, angle);
      lump(figure, { zone: 'leather', c, facing, half: [0.043 * k * size, 0.052 * k * size, 0.027 * k * size], square: 2.8, w, cols: 14, rows: 5, form: (v) => 1.05 - v * 0.16 });
      lump(figure, { zone: 'leather', c: add(c, [facing[0] * 0.004, 0.03 * k * size, facing[2] * 0.004]), facing, half: [0.045 * k * size, 0.021 * k * size, 0.03 * k * size], square: 2.8, w, cols: 14, rows: 2, shade: 0.75 });
    }
  }
};

export function buildOuter(figure: Figure, cover: Cover): void {
  const { wear } = figure.dna;
  OVERS[wear.over](figure, cover);
  WAISTS[wear.waist](figure, cover);
  BACKS[wear.back](figure, cover);
  // A hood has a collar of its own, unless one is there already.
  if (wear.head === 'hood' && wear.back !== 'cape' && wear.over !== 'mantle' && wear.over !== 'shawl') shoulders(figure, cover, COLLAR);
}

/** Hands, or gloves in their place, and the bare part of the arms. */
export function buildArms(figure: Figure, bareArm: number): void {
  const { hands } = figure.dna.wear;
  const k = figure.frame.wide;
  figure.draft.role = 'hand';
  buildHands(figure, hands === 'gloves' ? 'leather' : 'skin', hands === 'gloves' ? 1.12 : 1);
  figure.draft.role = 'garment';
  for (const side of SIDES) {
    if (hands !== 'gloves' || bareArm < 0.75) armTube(figure, side, { zone: 'skin', from: Math.max(0, bareArm - 0.06), to: 1.015, lift: (v) => -0.012 * k * smooth(0.93, 1.01, v), caps: ['open', 'open'] });
    if (hands === 'bare') continue;
    const [from, to] = hands === 'gloves' ? [0.84, 1.03] : [0.68, 0.96];
    armTube(figure, side, { zone: 'leather', from, to, rows: 40, caps: ['hem', 'hem'], lift: (v) => k * (0.02 + (hands === 'gloves' ? 0.012 * smooth(to, from, v) : 0.004 * smooth(to, from, v))) });
    if (hands === 'bracers' && figure.near) for (const at of [0.74, 0.88]) armTube(figure, side, { zone: 'metal', from: at, to: at + 0.022, rows: 90, caps: ['hem', 'hem'], lift: () => k * 0.028 });
  }
}
