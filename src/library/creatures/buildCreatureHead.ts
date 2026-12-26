import { rod } from '../body/fields';
import { tube, type Weights } from '../body/MeshDraft';
import { SIDES, signOf } from '../rig/Frame';
import { add, along, lerp, normalize, scale, smooth, type Vec3 } from '../vec';
import { Beast } from './Beast';
import { spike } from './buildBody';

const HEAD: Weights = [['Head', 1]];
const JAW: Weights = [['Jaw', 1]];

function skull(beast: Beast): void {
  const { frame, dna } = beast;
  const { body, form } = dna;
  const zone = beast.shortCoat;
  const h = frame.headLength;
  const brain = 1 - body.muzzle;
  const field = (p: Vec3): number => beast.skull(beast.toHead(p)) * h;
  beast.hide({ zone, cols: 40, rows: 44, facing: [0, 1, 0], closed: [true, true] }, field, (v) => frame.onHead([0, lerp(0, -0.05, v), lerp(brain * 0.22, 0.94, v)]), () => h * 0.6, ({ p, up }) => {
    const [x, y, z] = beast.toHead(p);
    const socket = Math.exp(-(((Math.abs(x) - 0.15) / 0.05) ** 2) - ((z - brain * 0.86) / 0.05) ** 2 - ((y - 0.055) / 0.04) ** 2);
    // Pale under the chin and round the mouth, as most beasts are.
    const pale = Math.max(smooth(-0.1, -0.8, up), smooth(0.72, 0.95, z) * smooth(0.02, -0.06, y)) * 0.9;
    const nostril = beast.near ? Math.exp(-(((Math.abs(x) - 0.028 * body.snout) / 0.011) ** 2) - ((z - 0.985) / 0.03) ** 2 - ((y + 0.03) / 0.013) ** 2) : 0;
    return { w: HEAD, edge: pale, shade: 1 - Math.min(0.88, socket * 0.55 + nostril) - smooth(-0.3, -1, up) * 0.4 };
  });
  // The bare nose, over the tip of the muzzle.
  if (form.coat === 'scale' || beast.far) return;
  const s = body.snout;
  beast.draft.grid({ zone: 'skin', cols: beast.count(14, 6), rows: beast.count(7, 3), inside: frame.onHead([0, -0.03, 0.85]) }, (u, v) => {
    const [a, b] = [(u - 0.5) * 2, (v - 0.5) * 2];
    // A square drawn in to a round one.
    const [x, y] = [a * Math.sqrt(1 - (b * b) / 2), b * Math.sqrt(1 - (a * a) / 2)];
    const wide = lerp(0.03, 0.05, smooth(-0.6, 0.7, y)) * s;
    const p = Beast.cast((q) => beast.skull(q), [x * wide, -0.03 + y * 0.034 * s, 0.86], normalize([x * 0.12, y * 0.14, 1]), 0.3);
    const rim = Math.max(Math.abs(a), Math.abs(b)) > 0.9;
    const hole = Math.exp(-(((Math.abs(x) - 0.55) / 0.2) ** 2) - ((y + 0.1) / 0.3) ** 2);
    return { p: frame.onHead(add(p, [0, 0, rim ? -0.006 : 0.009])), w: HEAD, shade: 1 - hole * 0.85 };
  });
}

/** The lower jaw, which opens, with a dark mouth over it. */
function jaw(beast: Beast): void {
  const { frame, dna } = beast;
  const { body } = dna;
  const h = frame.headLength;
  const s = body.snout;
  const brain = 1 - body.muzzle;
  const [root, tip]: [Vec3, Vec3] = [[0, -0.105, brain * 0.5], [0, -0.118 - 0.012 * s, 0.9]];
  const bone = rod(root, tip, 0.07 * s, 0.056 * s);
  const field = (p: Vec3): number => bone(beast.toHead(p)) * h;
  beast.hide({ zone: beast.shortCoat, cols: 22, rows: 22, facing: [0, 1, 0], closed: [true, true] }, field, (v) => frame.onHead([0, lerp(root[1], tip[1], v), lerp(root[2], tip[2], v)]), () => h * 0.2, ({ up, v }) => ({ w: JAW, edge: 0.9 * smooth(0.25, 0.6, v), shade: lerp(0.62, 0.9, smooth(0.4, -0.4, up)) }));
  if (beast.far) return;
  beast.draft.grid({ zone: 'membrane', cols: beast.count(8, 3), rows: beast.count(10, 3), inside: frame.onHead([0, -0.3, 0.7]) }, (u, v) => {
    const x = (u - 0.5) * 2 * lerp(0.062, 0.03, v) * s;
    return { p: frame.onHead([x, -0.072 - 0.012 * v + 0.008 * Math.cos((u - 0.5) * Math.PI), lerp(brain * 0.8, 0.9, v)]), w: JAW, shade: lerp(0.15, 0.55, v), flush: 1 };
  });
}

function eyes(beast: Beast): void {
  const { frame, dna } = beast;
  const brain = 1 - dna.body.muzzle;
  const slit = dna.form.coat === 'scale';
  // Hunters look ahead, the hunted to both sides.
  const ahead = dna.form.foot === 'hoof' && dna.features.tusks < 0.4 ? 0.3 : 1.05;
  for (const side of SIDES) {
    const sign = signOf(side);
    const from: Vec3 = [0, 0.045, brain * 0.72];
    const place = Beast.cast((q) => beast.skull(q), from, normalize([sign, 0.16, ahead * 0.55]), 0.5);
    const look = normalize([sign, 0.12, ahead]);
    const r = 0.05;
    const centre = along(place, look, -r * 0.55);
    const blind = dna.marks.eye === `blind${side}`;
    const [across, up] = [normalize([look[2], 0, -look[0]]), [0, 1, 0] as Vec3];
    const ball = (start: number, end: number, zone: 'dark' | 'iris' | 'skin', rows: number, out = 1, narrow = 1): void => beast.draft.grid({ zone, cols: beast.count(16, 6), rows, closed: true, inside: frame.onHead(centre) }, (u, v) => {
      const [a, b] = [u * Math.PI * 2, lerp(start, end, v)];
      const q = add(scale(look, Math.cos(b)), add(scale(across, Math.sin(b) * Math.cos(a) * narrow), scale(up, Math.sin(b) * Math.sin(a))));
      return { p: frame.onHead(add(centre, scale(q, r * out))), w: HEAD, shade: zone === 'skin' ? 0.55 : 1 };
    });
    ball(0, 0.42, blind ? 'iris' : 'dark', 2, 1.012, slit ? 0.4 : 1);
    ball(0, 1.02, 'iris', beast.count(4, 2));
    ball(1.02, 1.9, 'skin', beast.count(4, 2), 1.03);
    if (!beast.near) continue;
    // A heavy upper lid keeps the look of an animal instead of a doll.
    beast.draft.grid({ zone: beast.shortCoat, cols: 12, rows: 5, inside: frame.onHead(centre) }, (u, v) => {
      const a = lerp(-1.5, 1.5, u);
      const b = lerp(0.42 + 0.5 * (1 - Math.cos(a)), 2, v);
      const q = add(add(scale(look, Math.cos(a) * Math.cos(b)), scale(across, Math.sin(a))), scale(up, Math.cos(a) * Math.sin(b)));
      return { p: frame.onHead(add(centre, scale(q, r * 1.14))), w: HEAD, shade: lerp(0.5, 0.95, smooth(0, 0.4, v)) };
    });
  }
}

function ears(beast: Beast): void {
  const { frame, dna } = beast;
  const { ears: size } = dna.features;
  if (size < 0.05) return;
  const { ear } = dna.form;
  const zone = beast.shortCoat;
  const long = lerp(0.12, 0.5, size) * (ear === 'round' ? 0.62 : 1);
  for (const side of SIDES) {
    const sign = signOf(side);
    const torn = dna.marks.ear === `torn${side}`;
    const reach = long * (torn ? 0.62 : 1);
    const root: Vec3 = [0.125 * sign, 0.1, 0.05];
    const way: Vec3 = ear === 'drop' ? [0.9 * sign, 0.1, -0.05] : [0.42 * sign, 0.9, -0.12];
    const path = (v: number): Vec3 => add(along(root, normalize(way), reach * v), ear === 'drop' ? [0.02 * sign * v, -reach * 0.95 * v ** 1.7, 0.03 * v] : [0, 0, 0.05 * v * v]);
    const width = (v: number): number => (ear === 'round' ? Math.sqrt(Math.max(0.02, 1 - (v * 1.02) ** 4)) * 0.34 : Math.sin(Math.PI * (0.2 + v * 0.78)) ** 0.8 * 0.27) * long * (torn ? 1 - 0.45 * Math.exp(-(((v - 0.7) / 0.1) ** 2)) : 1);
    const facing: Vec3 = normalize([0.35 * sign, ear === 'drop' ? -0.4 : 0, 1]);
    tube(beast.draft, { zone, cols: beast.count(14, 6), rows: beast.count(12, 4), facing, caps: ['round', 'round'], swell: (angle, v) => (Math.cos(angle) > 0 ? -0.045 * long * frame.headLength * Math.sin(Math.PI * Math.min(1, v * 1.1)) * Math.cos(angle) : 0) }, (v) => ({
      c: frame.onHead(path(v)), front: 0.05 * long * frame.headLength, back: 0.05 * long * frame.headLength, side: width(v) * frame.headLength,
      w: [['Head', smooth(0.22, 0, v)], [`${side}Ear`, smooth(0, 0.22, v)]], shade: lerp(0.7, 1, smooth(0, 0.3, v)), edge: 0.25
    }));
  }
}

/** The way of a horn from its root, in head lengths, by kind. */
const HORNS: Readonly<Record<'ox' | 'ram' | 'spike' | 'stag', (v: number, size: number) => Vec3>> = {
  ox: (v, s) => [0.11 + 0.62 * s * Math.sin(v * 1.5), 0.14 + 0.42 * s * v ** 2.2, 0.04 + 0.12 * s * v],
  ram: (v, s) => {
    const turn = v * Math.PI * 1.75;
    const r = 0.23 * (0.5 + s) * (1 - v * 0.3);
    return [0.09 + 0.2 * (0.5 + s) * v, 0.13 + r * Math.sin(turn) * 0.95, 0.02 - r * (1 - Math.cos(turn)) * 0.8];
  },
  spike: (v, s) => [0.1 + 0.05 * v, 0.12 + 0.22 * s * v - 0.05 * v * v, 0.02 - 0.85 * s * v],
  stag: (v, s) => [0.07 + 0.75 * s * Math.sin(v * 1.9) * 0.8, 0.14 + 1.5 * s * v ** 0.92, 0.02 - 0.42 * s * Math.sin(v * Math.PI * 0.9)]
};

function horns(beast: Beast): void {
  const { frame, dna } = beast;
  const { horn } = dna.form;
  const size = dna.features.horns;
  if (horn === 'none' || size < 0.05) return;
  const way = HORNS[horn];
  const thick = { ox: 0.05, ram: 0.066, spike: 0.042, stag: 0.03 }[horn] * lerp(0.7, 1.2, size) * frame.headLength;
  for (const side of SIDES) {
    const sign = signOf(side);
    const broken = dna.marks.horn === `broken${side}`;
    const whole = broken ? 0.42 : 1;
    const at = (v: number): Vec3 => {
      const [x, y, z] = way(v, size);
      return frame.onHead([x * sign, y, z]);
    };
    const ridges = horn === 'ram' && beast.near ? thick * 0.1 : 0;
    tube(beast.draft, { zone: 'horn', cols: beast.count(12, 5), rows: beast.count(horn === 'ram' ? 34 : 18, 5), facing: [0.3, 0.2, 1], caps: ['open', broken ? 'flat' : 'round'], swell: (_, v) => ridges * Math.sin(v * whole * 90) }, (t) => {
      const v = t * whole;
      const r = thick * (horn === 'stag' ? lerp(1, 0.42, v) : (1 - v) ** 0.7 + 0.04);
      return { c: at(v), front: r, side: r, w: HEAD, shade: lerp(0.72, 1, smooth(0, 0.25, v)) };
    });
    if (horn !== 'stag') continue;
    for (const [v, up, ahead] of [[0.08, 0.25, 0.42], [0.36, 0.3, 0.38], [0.62, 0.4, 0.2], [0.84, 0.36, -0.22]] as const) {
      if (v > whole) continue;
      const root = at(v);
      const [x, y, z] = way(v, size);
      spike(beast, 'horn', root, frame.onHead([(x + 0.05) * sign, y + up * size, z + ahead * size]), thick * 0.62, HEAD, [0, -0.03 * frame.headLength, 0], 7, 5);
    }
  }
}

/** Fangs that hang and tusks that stand, by what the mouth is for. */
function teeth(beast: Beast): void {
  const { frame, dna } = beast;
  const size = dna.features.tusks;
  if (size < 0.1 || beast.far) return;
  const s = dna.body.snout;
  const h = frame.headLength;
  for (const side of SIDES) {
    const sign = signOf(side);
    if (dna.form.foot === 'hoof') {
      const root: Vec3 = [0.052 * s * sign, -0.1, 0.8];
      spike(beast, 'eye', frame.onHead(root), frame.onHead(add(root, [0.07 * size * sign, 0.2 * size, 0.02])), 0.02 * h * (0.6 + size), JAW, scale([0.05 * sign, -0.01, 0.05], h * size), 8, 7);
      continue;
    }
    for (const [z, long] of [[0.89, 1], [0.8, 0.5], [0.73, 0.42], [0.66, 0.36]] as const) {
      const x = lerp(0.075, 0.05, smooth(0.6, 0.92, z)) * s * sign;
      spike(beast, 'eye', frame.onHead([x, -0.075 * s, z]), frame.onHead([x * 1.02, -0.075 * s - 0.13 * size * long, z + 0.01]), 0.014 * h * (0.5 + size) * (0.6 + long * 0.4), HEAD);
      if (long < 1) spike(beast, 'eye', frame.onHead([x * 0.9, -0.09 * s, z + 0.035]), frame.onHead([x * 0.92, -0.09 * s + 0.07 * size, z + 0.035]), 0.012 * h * (0.5 + size), JAW);
    }
  }
}

export function buildCreatureHead(beast: Beast): void {
  skull(beast);
  jaw(beast);
  eyes(beast);
  ears(beast);
  horns(beast);
  teeth(beast);
}
