import type { Figure } from '../body/Figure';
import { legRadius, legTube } from '../body/limbs';
import { tube, type Weights, type Zone } from '../body/MeshDraft';
import { SIDES, jointOf, signOf, type Side } from '../rig/Frame';
import { lerp, profile, smooth } from '../vec';
import { rod } from './shapes';

/** Half width and height of a foot from heel to toe, against its length. */
const FOOT = profile([[0, 0.1, 0.2], [0.1, 0.13, 0.3], [0.28, 0.135, 0.34], [0.45, 0.15, 0.265], [0.65, 0.185, 0.19], [0.82, 0.175, 0.14], [1, 0.1, 0.095]]);

function footWeights(side: Side, v: number): Weights {
  const toes = smooth(0.6, 0.76, v);
  return [[`${side}Foot`, 1 - toes], [`${side}ToeBase`, toes]];
}

/** A foot, or a shoe where `thick` metres stand off it. */
function foot(figure: Figure, side: Side, zone: Zone, thick: number, sole: boolean): void {
  const { frame, draft } = figure;
  const ankle = jointOf(frame, `${side}Foot`);
  const l = frame.footLength;
  const outward = signOf(side) * 0.09;
  const roll = (v: number) => figure.dna.appearance && sole ? l*0.042*smooth(0.74,1,v)**2 : 0;
  const low = sole ? 0.014 : 0.002;
  const at = (v: number): number => (v - 0.27) * l * (1 + thick * 2);
  tube(draft, { zone, cols: figure.count(18, 6), rows: figure.count(16, 4), facing: [0, 1, 0], caps: ['round', 'round'] }, (v) => {
    const [half = 0, tall = 0] = FOOT(v);
    const top = Math.min(tall * l, frame.ankle * 1.25) + thick;
    return { c: [ankle[0] + outward * at(v), low + top / 2 + roll(v), at(v)], front: top / 2, side: half * l * 0.82 + thick, square: 2.7, w: footWeights(side, v), shade: 0.92 };
  });
  if (sole && !figure.far) {
    tube(draft, { zone: 'leather', cols: figure.count(14, 6), rows: figure.count(10, 4), facing: [0, 1, 0], caps: ['round', 'round'] }, (v) => {
      const [half = 0] = FOOT(v);
      return { c: [ankle[0] + outward * at(v), 0.0085 + roll(v), at(v)], front: 0.0085, side: half * l * 0.84 + thick + 0.002, square: 4, w: footWeights(side, v), shade: 0.34 };
    });
  }
  if (!sole && zone === 'skin' && figure.near) {
    for (let toe = 0; toe < 5; toe += 1) {
      const x = ankle[0] + outward * at(0.9) + signOf(side) * lerp(-0.13, 0.135, toe / 4) * l;
      const r = (toe === 0 ? 0.052 : 0.036 - toe * 0.002) * l;
      const z = at(0.86) - Math.abs(toe - 1) * 0.026 * l;
      rod(figure, 'skin', [[x, r * 1.2, z], [x, r, z + 0.14 * l]], (v) => r * lerp(1, 0.85, v), [[`${side}ToeBase`, 1]], { cols: 8, rows: 3 });
    }
  }
}

/** Trousers, bare legs, and what is on the feet. Only what shows is made: a boot has no foot in it. */
export function buildLegs(figure: Figure, skirt: number): void {
  const { wear } = figure.dna;
  const { frame, torso, draft } = figure;
  const k = frame.wide;
  const booted = wear.feet === 'boots';
  const wrapped = wear.feet === 'wraps';
  const top = booted ? 0.6 : wrapped ? 0.52 : 1;
  const cloth = wear.legs === 'trousers';
  const loose = 0.013 + figure.dna.body.build * 0.003;
  // Strip occluded pelvis & upper-thigh geometry under mid/long skirts while keeping a generous overlap margin.
  const from = skirt > 0.8 ? 0.42 : skirt > 0.42 ? Math.min(0.32, skirt - 0.18) : 0;
  if (from === 0) {
    tube(draft, { zone: cloth ? 'second' : 'linen', cols: figure.count(26, 8), rows: figure.count(8, 3), facing: [0, 0, 1], caps: ['round', 'open'] }, (v) => {
      const share = lerp(-0.1, 0.24, v);
      return { ...torso.ring(share, 0.006 * k), w: torso.weights(share), shade: 0.75 };
    });
  }
  const radius = legRadius(figure);
  for (const side of SIDES) {
    if (cloth) {
      legTube(figure, side, { zone: 'second', from, to: booted || wrapped ? top + 0.06 : 0.965, lift: (v) => k * (loose - 0.004 * smooth(0.55, 1, v)), creases: 0.005, caps: ['round', booted || wrapped ? 'open' : 'hem'] });
    }
    if (!cloth || !(booted || wrapped)) legTube(figure, side, { zone: 'skin', from: cloth ? 0.93 : from, to: cloth ? 1.03 : Math.min(1.03, top + 0.04), lift: () => 0, caps: [cloth ? 'open' : 'round', 'open'], rows: cloth ? 60 : 28 });
    if (booted) {
      legTube(figure, side, { zone: 'leather', from: top, to: 0.97, caps: ['hem', 'round'], creases: 0.0035, edge: () => 0, lift: (v) => k * (0.012 + 0.01 * smooth(top + 0.13, top, v) + 0.006 * smooth(0.9, 1, v)) + (cloth ? 0.006 * k * smooth(top + 0.2, top, v) : 0) });
      if (!figure.far) legTube(figure, side, { zone: 'leather', from: top - 0.012, to: top + 0.1, caps: ['hem', 'hem'], rows: 40, lift: () => k * 0.027 });
    } else if (wrapped) {
      legTube(figure, side, { zone: 'linen', from: top, to: 0.97, caps: ['hem', 'round'], rows: 60, lift: (v) => k * 0.009 + 0.0035 * k * Math.abs(Math.sin(v * 48)) });
    }
    if (wear.feet === 'bare') foot(figure, side, 'skin', 0, false);
    else if (wrapped) foot(figure, side, 'linen', 0.007, false);
    else {
      foot(figure, side, 'leather', booted ? 0.011 : 0.008, true);
      if (!booted && !figure.far) {
        const y = frame.ankle * 1.12;
        const [x, , z] = jointOf(frame, `${side}Foot`);
        const r = radius(1) + 0.012 * k;
        tube(draft, { zone: 'leather', cols: figure.count(16, 6), rows: 2, facing: [0, 0, 1], caps: ['open', 'hem'] }, (v) => ({ c: [x, y - 0.03 + v * 0.035, z - 0.002], front: r * 1.05, side: r, w: [[`${side}Foot`, 1]], shade: 0.9 }));
      }
    }
  }
}
