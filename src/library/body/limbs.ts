import { muscle as gains } from '../../config/realism.generated.json';
import { ARM, ARM_AXIS, jointOf, signOf, type Side } from '../rig/Frame';
import { along, clamp, lerp, profile, smooth, type Vec3 } from '../vec';
import type { Figure } from './Figure';
import { tube, type Ring, type TubeOptions, type Weights, type Zone } from './MeshDraft';

/** Radius of the bare arm at a share of its length, from shoulder to wrist. */
export function armRadius(figure: Figure, side?: Side): (v: number) => number {
  const { muscle, build, feminine, heavy = 0 } = figure.dna.body;
  const k = figure.frame.wide * (0.9 + muscle * 0.24 + Math.max(0, build) * 0.2 + Math.min(0, build) * 0.12) * (1 - feminine * 0.1);
  const slices = profile([[0, 0.047 * k], [0.12, 0.054 * k], [0.28, 0.048 * k * (0.94 + muscle * 0.14)], [0.5, 0.037 * k * (1 + heavy * 0.14)], [0.62, 0.041 * k * (1 + heavy * 0.28)], [0.85, 0.029 * k * (1 + heavy * 0.34)], [1, 0.0255 * k * (1 + heavy * 0.3)]]);
  if (figure.dna.appearance?.revision !== 4) return v => slices(v)[0]!;
  const tool = ['hammer','pick','fork','axe'].includes(figure.dna.wear.right);
  return v => slices(v)[0]! * (1 + (v < ARM.upper
    ? gains.upper*muscle*Math.sin(Math.PI*v/ARM.upper)**2
    : tool && side === 'Right' ? gains.tool*Math.sin(Math.PI*(v-ARM.upper)/(1-ARM.upper))**2 : 0));
}

/** Radius of the bare leg from hip to ankle. */
export function legRadius(figure: Figure): (v: number) => number {
  const { muscle, build, feminine, heavy = 0 } = figure.dna.body;
  const k = figure.frame.wide * (0.93 + muscle * 0.14 + Math.max(0, build) * 0.18 + Math.min(0, build) * 0.12);
  const slices = profile([[0, 0.09 * k * (1 + feminine * 0.05)], [0.2, 0.081 * k * (1 + feminine * 0.04)], [0.42, 0.06 * k], [0.52, 0.053 * k * (1 + heavy * 0.12)], [0.66, 0.055 * k * (0.95 + muscle * 0.1) * (1 + heavy * 0.14)], [0.86, 0.037 * k * (1 + heavy * 0.2)], [1, 0.034 * k * (1 + heavy * 0.2)]]);
  if (figure.dna.appearance?.revision !== 4) return v => slices(v)[0]!;
  return v => slices(v)[0]!*(1+muscle*(v<0.5 ? gains.thigh : gains.calf)*Math.sin(2*Math.PI*v)**2);
}

export function armWeights(side: Side, v: number): Weights {
  const bend = smooth(ARM.upper - 0.075, ARM.upper + 0.075, v);
  const turn = smooth(0.68, 0.9, v);
  const cap = smooth(0.1, -0.06, v) * 0.5;
  // The end of the arm bends with the hand, so that no gap opens at the wrist.
  const wrist = smooth(0.97, 1.03, v) * 0.6;
  return [[`${side}Shoulder`, cap], [`${side}Arm`, (1 - bend) * (1 - cap)], [`${side}ForeArm`, bend * (1 - turn)], [`${side}ForeArmTwist`, bend * turn * (1 - wrist)], [`${side}Hand`, bend * turn * wrist]];
}

export function legWeights(side: Side, v: number): Weights {
  const bend = smooth(0.43, 0.57, v);
  const hip = smooth(0.12, -0.05, v) * 0.6;
  const foot = smooth(0.95, 1.03, v) * 0.5;
  return [['Hips', hip], [`${side}UpLeg`, (1 - bend) * (1 - hip)], [`${side}Leg`, bend * (1 - foot)], [`${side}Foot`, foot]];
}

export interface LimbOptions {
  readonly zone: Zone;
  /** Shares of the limb it covers. */
  readonly from: number;
  readonly to: number;
  /** Metres off the bare limb. */
  readonly lift: (v: number) => number;
  readonly caps?: TubeOptions['caps'];
  /** Depth of creases in metres. */
  readonly creases?: number;
  readonly edge?: (v: number) => number;
  readonly cols?: number;
  readonly rows?: number;
  /** What `flush` says of the surface: rings, for metal. */
  readonly detail?: number;
  readonly join?: TubeOptions['join'];
}

/** Folds round a limb: cloth gathers at the joint and at the end, and hangs in long slanting folds between. `rows` is what there is to draw them with. */
function crease(figure: Figure, depth: number, joint: number, seed: number, rows: number): (angle: number, v: number) => number {
  if (figure.far || depth === 0) return () => 0;
  // Never more rings than the surface can show: a fold takes four rows.
  const rings = Math.min(7, rows / 4) * Math.PI * 2;
  return (angle, v) => {
    const gathered = Math.exp(-(((v - joint) / 0.13) ** 2)) + smooth(0.72, 0.96, v);
    const ring = Math.sin(v * rings + Math.sin(angle + seed) * 1.5 + seed * 9) * (0.65 + 0.35 * Math.cos(angle + seed * 5));
    const long = Math.sin(angle * 2 + v * 7 + seed * 3) * smooth(0, 0.2, v) * smooth(1, 0.7, v);
    return depth * (gathered * (0.35 + ring) + long * 0.55);
  };
}

export function armTube(figure: Figure, side: Side, { zone, from, to, lift, caps = ['round', 'hem'], creases = 0, edge, cols = 18, rows = 24, detail = 0, join }: LimbOptions): void {
  const { frame, draft } = figure;
  const start = jointOf(frame, `${side}Arm`);
  const radius = armRadius(figure,side);
  const axis = ARM_AXIS[side];
  const folds = crease(figure, creases * frame.wide, ARM.upper, figure.dna.seed * 7 + signOf(side), figure.count(rows));
  const place = (v: number): number => lerp(from, to, v);
  tube(draft, { zone, cols: figure.count(cols, 6), rows: figure.count(rows * (to - from), 3), facing: [0, 0, 1], caps, swell: (angle, v) => folds(angle, place(v)), ...(join ? { join } : {}) }, (v): Ring => {
    const s = place(v);
    const r = radius(s) + lift(s);
    // The calf of the arm sits a little behind, the biceps a little before.
    const extensor = figure.dna.appearance ? 0.007 * frame.wide * Math.exp(-(((s-0.66)/0.14)**2)) : 0;
    const bulge = 0.006 * frame.wide * Math.sin(clamp(s / ARM.upper) * Math.PI);
    const c = along(start, axis, frame.armLength * s);
    const inner = smooth(0.02, 0.2, s) * smooth(0.5, 0.2, s);
    return { c: [c[0], c[1], c[2] + bulge - extensor], front: r + extensor*0.42, side: r * lerp(1, 0.94, smooth(0.6, 1, s)), w: armWeights(side, s), shade: 1 - inner * 0.12, edge: edge?.(s) ?? 0, flush: detail };
  });
}

export function legTube(figure: Figure, side: Side, { zone, from, to, lift, caps = ['open', 'hem'], creases = 0, edge, cols = 20, rows = 28, detail = 0 }: LimbOptions): void {
  const { frame, draft } = figure;
  const top = jointOf(frame, `${side}UpLeg`);
  const radius = legRadius(figure);
  const folds = crease(figure, creases * frame.wide, 0.5, figure.dna.seed * 5 + signOf(side), figure.count(rows));
  const place = (v: number): number => lerp(from, to, v);
  tube(draft, { zone, cols: figure.count(cols, 6), rows: figure.count(rows * (to - from), 3), facing: [0, 0, 1], caps, swell: (angle, v) => folds(angle, place(v)) }, (v): Ring => {
    const s = place(v);
    const r = radius(s) + lift(s);
    const calf = -0.012 * frame.wide * Math.exp(-(((s - 0.67) / 0.13) ** 2)) + 0.006 * frame.wide * Math.exp(-(((s - 0.25) / 0.2) ** 2));
    const c: Vec3 = [top[0], top[1] - frame.legLength * s, calf];
    return { c, front: r * 1.02, side: r * lerp(0.96, 1, s), w: legWeights(side, s), shade: lerp(0.62, 1, smooth(0.02, 0.35, s)), edge: edge?.(s) ?? 0, flush: detail };
  });
}
