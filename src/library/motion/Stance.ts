import { SIDES, type Side } from '../rig/Frame';
import { lerp, type Vec3 } from '../vec';

/** Turns about x (nod), y (turn) and z (tilt), in radians. */
export type Turn = readonly [nod: number, turn: number, tilt: number];

export interface FootAt {
  readonly roll?: number;
  /** The ankle from where it rests, in leg lengths. */
  readonly at: Vec3;
  /** Heel up. */
  readonly pitch: number;
  /** Turned outward. */
  readonly out: number;
}

/** How the hand is turned: as the arm leaves it, upright as for carrying, or with a tool that swings with the arm. */
export type Grasp = 'free' | 'carry' | 'swing' | 'flat';

export interface ArmAt {
  readonly wrist?: number;
  readonly lift?: number;
  readonly toolPitch?: number;
  readonly swing?: number;
  /** Radians a carried thing is turned about the length of the body. */
  readonly aside?: number;
  readonly strike?: number;
  /** The wrist from the shoulder, in arm lengths, as the chest sees it. Outward is +x on both sides. */
  readonly reach: Vec3;
  /** Which way the elbow points. */
  readonly pole: Vec3;
  readonly grasp: Grasp;
  /** 0 open to 1 a fist. */
  readonly curl: number;
}

/** What a body does at one moment, before it is known whose body it is. Lengths are in leg and arm lengths, so it fits every race. */
export interface Stance {
  readonly hip: Vec3;
  readonly hipTurn: Turn;
  readonly chest: Turn;
  readonly head: Turn;
  readonly feet: Readonly<Record<Side, FootAt>>;
  readonly arms: Readonly<Record<Side, ArmAt>>;
  readonly jaw?: number;
  /** Radians the whole body has gone over backwards about its heels. */
  readonly over?: number;
  /** How far a cloak blows back. */
  readonly wind?: number;
}

export const both = <T>(make: (side: Side) => T): Record<Side, T> => ({ Left: make(SIDES[0]!), Right: make(SIDES[1]!) });

/** Part of the way from one arm to another, holding what it holds as the first does. */
export const armBetween = (from: ArmAt, to: ArmAt, share: number): ArmAt => {
  const mixed = (a: Vec3, b: Vec3): Vec3 => [lerp(a[0], b[0], share), lerp(a[1], b[1], share), lerp(a[2], b[2], share)];
  return { ...from, reach: mixed(from.reach, to.reach), pole: mixed(from.pole, to.pole), curl: lerp(from.curl, to.curl, share), aside: lerp(from.aside ?? 0, to.aside ?? 0, share) };
};

/** An arm that hangs: swung forward, held off the body and bent, in radians. */
export function hanging(forward: number, off: number, bend: number, curl = 0.28): ArmAt {
  const [upper, lower] = [forward, forward + bend];
  const down = 0.53 * Math.cos(upper) + 0.47 * Math.cos(lower);
  return { reach: [Math.sin(off) * down, -Math.cos(off) * down, 0.53 * Math.sin(upper) + 0.47 * Math.sin(lower)], pole: [0.18, 0, -1], grasp: 'free', curl };
}

/** An arm that carries something upright before the body. */
export const carrying = (sway = 0): ArmAt => ({ reach: [0.05, -0.5 + sway * 0.1, 0.43 + sway], pole: [0.35, -0.5, -1], grasp: 'carry', curl: 0.92 });
