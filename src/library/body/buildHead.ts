import { HAIR_UNDER } from '../clothes/headwear';
import { browLine, browLocks } from './groom';
import { buildPortrait } from './portrait';
import { add, along, clamp, lerp, mix3, normalize, profile, scale, smooth, type Vec3 } from '../vec';
import { RACES } from '../catalog';
import type { Figure } from './Figure';
import { tube, type Weights } from './MeshDraft';
import art from '../../config/appearance.generated.json';
import { openMouth } from './mouth';
import { globe } from './landmarks';
import { sideOf } from './faceField';
import { beardMask } from './hairline';
import { SIDES, signOf } from '../rig/Frame';

const HEAD: Weights = [['Head', 1]];
/** Columns gather at the face. */
const gather = (u: number): number => {
  const t = u * 2 - 1;
  return Math.PI * (0.52 * t + 0.48 * t * t * t);
};

/** Direction from the middle of the head: `u` round it from the nape, `v` from the throat up. */
export function headDirection(u: number, v: number): Vec3 {
  const turn = gather(u);
  // Rows gather between chin and brow.
  const rise = Math.PI * (v - 0.055 * Math.sin(v * Math.PI * 2));
  const ring = Math.sin(rise);
  return [Math.sin(turn) * ring, -Math.cos(rise), Math.cos(turn) * ring];
}

/** Rows of the face lie where it has most to show, as [middle, breadth, how many more] by height: lips, the base of the nose, eyes. */
const FACE_ROWS = [[0.86, 0.07, 3.4], [1.12, 0.09, 1.7], [1.57, 0.13, 1.2]] as const;
const ROW_SUMS = ((): number[] => {
  const sums = [0];
  for (let i = 0; i < 256; i += 1) {
    const rise = ((i + 0.5) / 256) * Math.PI;
    sums.push(sums[i]! + 1 + FACE_ROWS.reduce((all, [middle, wide, more]) => all + more * Math.exp(-(((rise - middle) / wide) ** 2)), 0));
  }
  return sums.map((sum) => sum / sums[256]!);
})();

function faceDirection(u: number, v: number): Vec3 {
  let i = 0;
  while (i < 255 && ROW_SUMS[i + 1]! < v) i += 1;
  const rise = ((i + clamp((v - ROW_SUMS[i]!) / (ROW_SUMS[i + 1]! - ROW_SUMS[i]!))) / 256) * Math.PI;
  const t = u * 2 - 1;
  const turn = Math.PI * (0.36 * t + 0.64 * t * t * t);
  return [Math.sin(turn) * Math.sin(rise), -Math.cos(rise), Math.cos(turn) * Math.sin(rise)];
}

/** The jaw takes the chin and the lower lip along when it opens. */
export function headWeights(figure: Figure, p: Vec3): Weights {
  const { mouthY } = figure.head.marks;
  const jaw = smooth(mouthY + 0.004, mouthY - 0.012, p[1]) * smooth(-0.02, 0.14, p[2]) * smooth(0.3, 0.12, Math.abs(p[0]));
  const throat = smooth(-0.4, -0.52, p[1]) * smooth(0.2, 0, p[2]);
  return [['Head', (1 - jaw) * (1 - throat * 0.6)], ['Jaw', jaw * (1 - throat)], ['Neck', throat * 0.6]];
}

/** An old cut across brow and cheek on one side. The material shows it on those who have scars. */
function scarOf(figure: Figure): (p: Vec3) => number {
  const random = figure.random('scar');
  const sign = random.next() < 0.5 ? 1 : -1;
  const [x, slant, top, long] = [random.between(0.07, 0.17) * sign, random.between(-0.45, 0.45), random.between(-0.08, 0.2), random.between(0.14, 0.28)];
  return (p) => {
    if (p[2] < 0.05) return 0;
    const down = top - p[1];
    return smooth(0.016, 0.006, Math.abs(p[0] - x - down * slant)) * smooth(-0.02, 0.02, down) * smooth(long + 0.02, long - 0.02, down);
  };
}

function face(figure: Figure): void {
  const { draft, head } = figure;
  const scar = scarOf(figure);
  const stubble = figure.dna.hair.beard === 'stubble' ? 0.52 : 0;
  const detailed = figure.dna.appearance;
  const cols = figure.count(detailed ? art.face.columns : 84, 14);
  const rows = figure.count(detailed ? art.face.rows : 72, 12);
  draft.grid({ zone: 'skin', cols, rows, closed: true }, (u, v) => {
    const p = head.cast(faceDirection(u, v));
    return { p: head.world(p), w: headWeights(figure, p), shade: head.shade(p) * (1 - stubble * beardMask(p)), flush: head.flush(p), edge: scar(p) };
  });
  if (detailed && figure.near) openMouth(figure, cols, rows);
}

function neck(figure: Figure): void {
  const { draft, torso, frame, head } = figure;
  const top = head.world([0, -0.24, -0.075]);
  const low = torso.ring(1.02);
  const thick = 0.06 * frame.wide * figure.dna.body.neck;
  // Never wider than the jaw it disappears in.
  const jaw = 0.205 * head.wide * frame.headHeight;
  const cords = figure.near ? 0.0035 * frame.wide * (0.4 + figure.dna.body.muscle) : 0;
  tube(draft, {
    zone: 'skin', cols: figure.count(26, 8), rows: figure.count(9, 2), facing: [0, 0, 1],
    swell: (angle, v) => cords * Math.exp(-(((Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle))) - 0.62 - v * 0.9) / 0.2) ** 2))
  }, (v) => {
    const c = mix3([0, torso.y(0.93), low.c[2]], top, v);
    // Trapezius blends sideways into the shoulders while front/back stay trim without a sharp collar flare.
    const frontR = lerp(thick * (0.94 + 0.14 * Math.exp(-v * 3.0)), Math.min(thick * 0.96, jaw), smooth(0.25, 0.85, v));
    const sideR = lerp(thick * (0.98 + 0.34 * Math.exp(-v * 2.4)), Math.min(thick * 0.98, jaw), smooth(0.25, 0.85, v));
    return { c, front: frontR, side: sideR, w: [['Spine2', 1 - smooth(0.05, 0.4, v)], ['Neck', smooth(0.05, 0.4, v) * (1 - smooth(0.6, 1, v))], ['Head', smooth(0.6, 1, v)]], shade: lerp(0.95, 0.5, smooth(0.3, 0.9, v)) };
  });
}

function eyes(figure: Figure): void {
  const { draft, head, dna } = figure;
  const { eyeRadius: r } = head.marks;
  const baseTilt = figure.dna.race === 'human' || dna.race === 'dwarf' ? 0.02 : 0.14;
  // Individual eye slant varies from subtly hooded/level to upswept almond.
  const tilt = baseTilt + (dna.face.cheeks - 0.5) * 0.12 - (dna.face.brow - 0.5) * 0.08;
  // Relaxed upper-eyelid drape covering the top ~35% of the iris for a calm, grounded gaze.
  const open = 0.155 + dna.face.eyes * 0.105;
  for (const side of SIDES) {
    const sign = signOf(side);
    draft.role = 'eye';
    const centre = globe(head, sign);
    if (figure.far) {
      // A dark almond is all that is seen of an eye from there.
      draft.grid({ zone: 'dark', cols: 2, rows: 2, inside: head.world([0, 0, 0]) }, (u, v) => {
        const [x, y] = [(u - 0.5) * r * 1.9, (v - 0.5) * r * 1.1 * Math.sin(Math.PI * clamp(u, 0.12, 0.88))];
        const p = head.before(centre[0] + x, centre[1] + y);
        return { p: head.world([p[0], p[1], p[2] + 0.012]), w: HEAD };
      });
      continue;
    }
    const ball = (from: number, to: number, zone: 'dark' | 'iris' | 'eye', rows: number, out = 1): void => {
      draft.grid({ zone, cols: figure.near ? 24 : figure.count(20, 8), rows, closed: true, inside: head.world(centre) }, (u, v) => {
        const a = lerp(from, to, v);
        const turn = u * Math.PI * 2;
        const dx = Math.sin(a) * Math.cos(turn);
        const dy = Math.sin(a) * Math.sin(turn);
        const p = add(centre, scale([dx, dy, Math.cos(a)], r * out));
        const lidShadow = smooth(-0.22, 0.28, dy);
        const cornerAO = smooth(0.24, 0.82, Math.abs(dx));
        const fibres = 0.1 * Math.sin(turn * 17 + v * 5) + 0.05 * Math.sin(turn * 29 - v * 3);
        const collarette = 0.15 * Math.exp(-(((v - 0.24) / 0.22) ** 2));
        const shade = zone === 'iris'
          ? Math.max(0.18, (lerp(0.98, 0.22, smooth(0.58, 1, v)) + fibres + collarette) * (1 - lidShadow * 0.56))
          : zone === 'eye'
            ? Math.max(0.28, lerp(0.88, 0.44, v) * (1 - lidShadow * 0.58) * (1 - cornerAO * 0.4))
            : 1;
        return { p: head.world(p), w: [[`${side}Eye`, 1]], shade, flush: zone === 'dark' ? 1 : 0 };
      });
    };
    const iris = 0.55 + dna.face.eyes * 0.05;
    const { eye } = dna.marks;
    // A blind eye is milk white from rim to rim.
    const blind = eye.startsWith('blind') && sideOf(eye) === sign;
    ball(0, iris * 0.45, blind ? 'eye' : 'dark', 1, 1.004);
    ball(iris * 0.45, iris, blind ? 'eye' : 'iris', figure.near ? 3 : 1, 1.004);
    ball(iris, 1.75, 'eye', figure.count(7, 3));
    draft.role = 'lid';
    for (const upper of [true, false]) {
      draft.grid({ zone: 'skin', cols: figure.count(16, 6), rows: figure.count(9, 3), inside: head.world(centre) }, (u, v) => {
        const a = lerp(-1.32, 1.32, u);
        const lid = open * Math.cos(a * 1.16) ** 0.8 + tilt * Math.sin(a) * sign;
        const edge = upper ? lid : -open * 0.88 * Math.cos(a * 1.16) + tilt * Math.sin(a) * sign;
        const b = upper ? lerp(edge, 1.9, v) : lerp(-1.9, edge, v);
        const rim = upper ? v : 1 - v;
        const fold = upper ? Math.exp(-(((rim - 0.42) / 0.11) ** 2)) : 0;
        const thick = (upper ? 1.08 : 1.068) + smooth(0, 0.25, rim) * 0.055 - fold * 0.032;
        const p = add(centre, scale([Math.sin(a), Math.cos(a) * Math.sin(b), Math.cos(a) * Math.cos(b)], r * thick));
        const lidShade = upper
          ? lerp(0.03, 0.9, smooth(0, 0.22, rim)) * (1 - fold * 0.3)
          : lerp(0.44, 0.95, smooth(0, 0.24, rim));
        return { p: head.world(p), w: [[upper ? `${side}Lid` : 'Head', 1]], shade: lidShade, flush: upper ? 0.08 : 0.16 };
      });
    }
  }
}

function brows(figure: Figure): void {
  if (figure.far) return;
  const { draft, head, dna } = figure;
  const { eyeX } = head.marks;
  const thick = 0.0095 + dna.hair.brows * 0.013;
  const angry = dna.face.brow * 0.028;
  const shade = (RACES[dna.race].browShade ?? 1) * 0.66;
  for (const side of SIDES) {
    const sign = signOf(side);
    const h = head.frame.headHeight;
    tube(draft, {
      zone: 'hair', cols: 6, rows: figure.near ? 15 : figure.count(9, 4), facing: [0, 1, 0], caps: ['round', 'round'],
      swell: (angle, v) => figure.near ? 0.0026 * h * (Math.sin(angle * 3 + v * 34) + 0.45 * Math.sin(angle * 5 - v * 22)) * Math.sin(Math.PI * v) : 0
    }, (v) => {
      const x = lerp(eyeX * 0.36, eyeX * 1.66, v);
      const y = head.form ? browLine(figure,v) : 0.082 - angry * (1 - v) + Math.sin(v * Math.PI * 0.8) * 0.018 - v * v * 0.028;
      const p = head.before(x * sign, y);
      const taper = Math.sin(Math.PI * clamp(v * 0.86 + 0.12)) ** 0.55 * lerp(1.06, 0.44, smooth(0.48, 1, v));
      const rootShade = shade * lerp(0.68, 1, Math.sin(Math.PI * clamp(v * 0.88 + 0.06)) ** 0.45);
      return { c: head.world(along(p, head.normal(p), thick * 0.01)), front: thick * taper * h, side: thick * 0.34 * taper * h, w: HEAD, shade: rootShade };
    });
    if (head.form && figure.near) browLocks(figure,sign,thick);
  }
}

function ears(figure: Figure): void {
  const { draft, head, dna } = figure;
  if (HAIR_UNDER[dna.wear.head] === 'covered') return;
  const { ears: long, earSpread } = dna.face;
  if (figure.far && long < 0.2) return;
  const h = head.frame.headHeight;
  const torn = sideOf(dna.marks.ear);
  for (const side of SIDES) {
    const sign = signOf(side);
    const root = head.cast(normalize([0.93 * sign, -0.1, -0.12]));
    const out = normalize([lerp(0.32, 1, earSpread) * sign, lerp(0.75, 0.28, earSpread), lerp(-0.62, -0.34, earSpread)]);
    // A torn ear lost its tip and has a nick in its rim.
    const whole = torn === sign ? 0.62 : 1;
    const nick = (v: number): number => (torn === sign ? 1 - 0.5 * Math.exp(-(((v - 0.66) / 0.09) ** 2)) : 1);
    const reach = (0.02 + long * 0.66) * whole;
    const path = (v: number): Vec3 => {
      const low: Vec3 = [root[0] - 0.012 * sign, root[1] - 0.075, root[2]];
      const lift = add(low, [0.035 * sign * Math.sin(v * Math.PI * 0.75), 0.19 * v * (1 - long * 0.42) * lerp(whole, 1, 0.5), -0.035 * v]);
      return along(lift, out, reach * v ** 1.35);
    };
    // An ear that lies back is a broad leaf, one that stands out a narrow blade.
    const blade = 0.075 * long * (1 - earSpread);
    // Half width in the plane of the ear, from the lobe to the tip.
    const width = profile([[0, 0.018], [0.2, 0.05 + blade * 0.5], [0.5, 0.066 + long * 0.02 + blade], [0.78, 0.05 - long * 0.012 + blade * 0.4], [1, 0.022 - long * 0.018]]);
    if (dna.appearance) for (let i=0;i<=8;i++) {
      const t = i/8;
      figure.earBounds.push({centre:head.world(path(t)),radius:width(t)[0]!*nick(t)*h});
    }
    tube(draft, {
      zone: 'skin', cols: figure.count(14, 6), rows: figure.count(14, 4), facing: normalize([0.45 * sign * (1 - earSpread), 0, 1]), caps: ['round', 'round'],
      swell: (angle, v) => {
        // The bowl: the outer side sinks in behind the rim.
        const outer = Math.sin(angle) * sign;
        return figure.near && outer * (out[1] > 0 ? -1 : 1) > 0 ? -0.0075 * h * Math.sin(Math.PI * clamp(v * 1.05)) * Math.abs(Math.sin(angle)) : 0;
      }
    }, (v) => ({ c: head.world(path(v)), front: width(v)[0]! * nick(v) * h, side: 0.0155 * h * (1 - v * 0.45), w: HEAD, shade: 0.92 }));
  }
}

function tusks(figure: Figure): void {
  const { draft, head, dna } = figure;
  if (dna.face.tusks < 0.08 || figure.far) return;
  const h = head.frame.headHeight;
  const { mouthY, mouthHalf } = head.marks;
  const broken = sideOf(dna.marks.tusk);
  for (const side of SIDES) {
    const sign = signOf(side);
    const size = dna.face.tusks;
    const left = broken === sign ? 0.42 : 1;
    const root = head.before(mouthHalf * 0.72 * sign, mouthY - 0.012);
    tube(draft, { zone: 'eye', cols: 8, rows: 5, facing: [1, 0, 0], caps: ['open', broken === sign ? 'flat' : 'round'] }, (t) => {
      const v = t * left;
      return {
      c: head.world([root[0] + 0.018 * sign * v, root[1] - 0.012 + (0.03 + size * 0.085) * v, root[2] - 0.012 + 0.03 * Math.sin(v * 2)]),
      front: (0.009 + size * 0.009) * h * (1 - v * 0.85), side: (0.009 + size * 0.009) * h * (1 - v * 0.85), w: [['Jaw', 1]], shade: lerp(0.6, 0.95, v)
      };
    });
  }
}

/** A patch over a lost eye, on a strap that goes round the head slantwise. */
function eyePatch(figure: Figure): void {
  const { draft, head, dna } = figure;
  const { eye } = dna.marks;
  const sign = sideOf(eye);
  if (!eye.startsWith('patch') || sign === 0) return;
  const { eyeX, eyeY } = head.marks;
  draft.grid({ zone: 'leather', cols: figure.count(14, 4), rows: figure.count(12, 4), inside: head.world([0, 0, 0]) }, (u, v) => {
    const [x, y] = [(u - 0.5) * 2, (v - 0.5) * 2];
    // A rounded shield: straight above, pointed below.
    const half = 0.092 * Math.sqrt(Math.max(0.02, 1 - Math.max(0, -y) ** 1.7 * 0.96));
    const p = head.before((eyeX + x * half) * sign, eyeY + 0.014 + y * 0.078);
    const bulge = 0.026 * (1 - x * x) * (1 - y * y) + 0.012;
    return { p: head.world([p[0], p[1], Math.max(p[2], 0.27) + bulge]), w: HEAD, edge: Math.max(Math.abs(x), Math.abs(y)) > 0.85 ? 1 : 0 };
  });
  if (figure.far) return;
  draft.grid({ zone: 'leather', cols: figure.count(64, 12), rows: 2, closed: true, inside: head.world([0, 0, 0]) }, (u, v) => {
    const turn = u * Math.PI * 2;
    const p = head.cast(normalize([Math.sin(turn), 0.12 + 0.2 * Math.sin(turn) * -sign + (v - 0.5) * 0.045, Math.cos(turn)]));
    return { p: head.world(along(p, head.normal(p), v === 0.5 ? 0.013 : 0.008)), w: HEAD };
  });
}

export function buildHead(figure: Figure): void {
  if (figure.head.form) {
    buildPortrait(figure, scarOf(figure), sideOf);
    figure.draft.role = 'brow';
    brows(figure);
    figure.draft.role = 'patch';
    eyePatch(figure);
    return;
  }
  figure.draft.role = 'face';
  face(figure);
  figure.draft.role = 'body';
  neck(figure);
  eyes(figure);
  figure.draft.role = 'brow';
  brows(figure);
  figure.draft.role = 'face';
  ears(figure);
  figure.draft.role = 'tusk';
  tusks(figure);
  figure.draft.role = 'patch';
  eyePatch(figure);
}
