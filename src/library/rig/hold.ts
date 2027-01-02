import art from '../../config/appearance.generated.json';
import { add, along, conjugate, cross, fromBasis, multiply, normalize, rotate, scale, type Quat, type Vec3 } from '../vec';
import { ARM_AXIS, PALM_AXIS, jointOf, signOf, type Frame, type Side } from './Frame';

/** How a palm looks when it carries: inward about a shaft that stands, down over a handle that lies across, or up under a load. */
export type Hold = 'upright' | 'over' | 'under';
const HOLDS: Readonly<Record<string, Hold>> = { basket: 'over', lantern: 'over', book: 'under' };
export const holdOf = (tool: string): Hold => HOLDS[tool] ?? 'upright';
const PALMS: Readonly<Record<Hold, Vec3>> = { upright: [-1, -0.12, 0], over: [-0.3, -1, 0], under: [-0.35, 1, 0] };

/** The way a hand points, and its palm looks, when it carries something before the body. */
const point = (side: Side): Vec3 => normalize([-0.14 * signOf(side), 0.04, 1]);
const palm = (side: Side, hold: Hold): Vec3 => {
  const way = point(side);
  const [across, up, ahead] = PALMS[hold];
  const inward: Vec3 = [across * signOf(side), up, ahead];
  return normalize(along(inward, way, -(inward[0] * way[0] + inward[1] * way[1] + inward[2] * way[2])));
};

/** How a hand that carries something is turned from its rest: every tool is made upright for this. */
export function holdTurn(side: Side, hold: Hold = 'upright'): Quat {
  const rest = fromBasis(ARM_AXIS[side], PALM_AXIS[side], cross(ARM_AXIS[side], PALM_AXIS[side]));
  const held = fromBasis(point(side), palm(side, hold), cross(point(side), palm(side, hold)));
  return multiply(held, conjugate(rest));
}

/** Where a fist closes, at rest. */
export function gripPoint(frame: Frame, side: Side): Vec3 {
  const h = frame.handLength;
  return add(jointOf(frame, `${side}Hand`), add(scale(ARM_AXIS[side], 0.5 * h), scale(PALM_AXIS[side], 0.17 * h)));
}

/** From a place about the grip, as it is when carried, to where it is at rest. */
export function heldSpace(frame: Frame, side: Side, hold: Hold = 'upright'): { at: (p: Vec3) => Vec3; way: (v: Vec3) => Vec3 } {
  const back = conjugate(holdTurn(side, hold));
  const grip = gripPoint(frame, side);
  return { at: (p) => add(grip, rotate(back, p)), way: (v) => rotate(back, v) };
}

export const AXE = { centre:[0,0.31,0.2] as Vec3, axis:[0,-0.37,0.93] as Vec3, reach:0.085 };
export const FORK_TIP: Vec3 = [0,0.92,0.02];
export const HAMMER = { centre: [0,0.265,0.106] as Vec3, axis: [0,-0.37,0.93] as Vec3, reach: 0.07, radius: art.grip.hammer, shaft: [0,1,0.4] as Vec3 };
export const toolScale = (frame: Frame, hands: number) => frame.tall * (1+hands) / 2;
