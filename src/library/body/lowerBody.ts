import { HAIR_UNDER } from '../clothes/headwear';
import { jointOf } from '../rig/Frame';
import { lerp, mix3, profile, smooth, type Vec3 } from '../vec';
import { curve } from './curve';
import type { Figure } from './Figure';
import { tube, type Weights } from './MeshDraft';
import { buildWeaverBody } from './weaverBody';

/** Radius of the body of a snake from the hips to its tip, in heights. */
const COIL = profile([[0, 0.084], [0.12, 0.098], [0.3, 0.098], [0.55, 0.078], [0.8, 0.043], [1, 0.006]]);

/** The pale side of a snake: before where it stands, and below where it lies. */
const belly = (angle: number): number => smooth(0.45, 0.85, Math.sin(angle));

/** A snake's body: it stands on its first bend, and the rest trails and follows one joint after another. */
function coil(figure: Figure): void {
  const { frame, draft } = figure;
  const { height: h, hipY } = frame;
  const at = (x: number, y: number, z: number): Vec3 => [x * h, y * h, z * h];
  const path = [[0, hipY + frame.torso * 0.04, 0] as Vec3, at(0, hipY / h * 0.62, 0.035), at(0, 0.16, 0.05), at(0.02, 0.085, -0.1), at(0.13, 0.083, -0.27), at(0.06, 0.07, -0.46), at(-0.1, 0.052, -0.58), at(-0.09, 0.034, -0.76), at(0.02, 0.018, -0.88), at(0.1, 0.008, -0.95)];
  const [leg, foot, toe] = ['LeftLeg', 'LeftFoot', 'LeftToeBase'].map((bone) => jointOf(frame, bone)[2]) as [number, number, number];
  tube(draft, { zone: 'scale', cols: figure.count(32, 8), rows: figure.count(72, 18), facing: [1, 0, 0], caps: ['round', 'round'] }, (v) => {
    const c = curve(path, v);
    const r = COIL(v)[0]! * h;
    // Round where it lies, and as flat as the trunk where the trunk goes into it.
    const own = smooth(0, 0.2, v);
    const trunk = figure.torso.ring(0);
    // Where it stands it turns with the hip, so that it lies down whole in a fall.
    const stem = smooth(hipY, hipY * 0.78, c[1]);
    const low = v < 0.3 ? smooth(0.3 * h, 0.11 * h, c[1]) : 1;
    const past = (joint: number): number => (v < 0.3 ? 0 : smooth(joint + 0.07 * h, joint - 0.07 * h, c[2]));
    const [second, third] = [past(foot), past(toe)];
    const w: Weights = [['Hips', (1 - low) * (1 - stem)], ['LeftUpLeg', (1 - low) * stem], ['LeftLeg', low * (1 - second)], ['LeftFoot', low * second * (1 - third)], ['LeftToeBase', low * second * third]];
    return { c, front: lerp(trunk.side * 0.94, r * 1.12, own), side: lerp(trunk.front * 0.94, r, own), w, edge: belly, shade: 1 - 0.25 * smooth(leg - 0.02 * h, leg + 0.05 * h, c[2]) * low };
  });
}

/** Six small eyes over the two that turn. */
function spiderEyes(figure: Figure): void {
  const { head, draft, frame } = figure;
  for (const [x, y, size] of [[0.05, 0.13, 0.021], [0.115, 0.17, 0.017], [0.2, 0.115, 0.018]] as const) for (const sign of [1, -1]) {
    const c = head.world(mix3(head.before(x * sign, y), [x * sign, y, 0], 0.035));
    const r = size * frame.headHeight;
    tube(draft, { zone: 'dark', cols: figure.count(10, 5), rows: 2, facing: [0, 1, 0], caps: ['round', 'round'] }, (v) => ({ c: [c[0], c[1], c[2] + (v - 0.5) * r * 0.2], front: r, side: r, w: [['Head', 1]] }));
  }
}

/** The hood of a cobra, spread behind the neck. */
function cowl(figure: Figure): void {
  const { draft, frame } = figure;
  const k = frame.headHeight;
  const [low, high] = [frame.neckY - 0.1 * k, frame.headCentre[1] + 0.42 * k];
  const wide = profile([[0, 0.34], [0.3, 0.62], [0.62, 0.74], [0.86, 0.56], [1, 0.28]]);
  tube(draft, { zone: 'scale', cols: figure.count(36, 10), rows: figure.count(18, 5), facing: [0, 0, 1], caps: ['round', 'round'] }, (v) => {
    const y = lerp(low, high, v);
    const up = smooth(0.1, 0.55, v);
    return {
      c: [0, y, frame.headCentre[2] - lerp(0.2, 0.3, v) * k], front: 0.07 * k, back: 0.09 * k, side: wide(v)[0]! * k, square: 1.7, edge: (angle) => smooth(0.1, 0.6, Math.cos(angle)),
      w: [['Spine2', (1 - up) * 0.6], ['Neck', (1 - up) * 0.4], ['Head', up]], shade: lerp(0.85, 1, v)
    };
  });
}

/** What is below the hips of somebody without legs, and what else their people have that no other does. */
export function buildLowerBody(figure: Figure): void {
  figure.draft.role = 'body';
  if (figure.dna.body.form === 'spider') {
    buildWeaverBody(figure);
    if (!figure.far) spiderEyes(figure);
  } else {
    coil(figure);
    // Under cloth round the whole head it is folded away.
    if (HAIR_UNDER[figure.dna.wear.head] !== 'covered') cowl(figure);
  }
  figure.draft.role = 'garment';
}
