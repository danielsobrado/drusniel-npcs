import { conjugate, cross, fromBasis, length, normalize, sub, type Quat, type Vec3 } from '../vec';

/** Radians from straight ahead at which the four legs of a side stand, how far out, and how high their knees are. */
const LEGS = [[0.5, 1.1, 1.18], [1.12, 0.94, 1.3], [1.82, 0.94, 1.3], [2.5, 1.18, 1.26]] as const;
const SIDES = [['Left', 1], ['Right', -1]] as const;
/** The bones of a leg, from the body to the claws. */
export const WEAVER_SEGMENTS = ['Femur', 'Tibia', 'Tarsus'] as const;
export type WeaverSegment = (typeof WEAVER_SEGMENTS)[number];

export const WEAVER_LEGS: readonly string[] = SIDES.flatMap(([side]) => LEGS.map((_, i) => `${side}Leg${i + 1}`));

/** One of eight legs at rest: where it joins the body, its knee, its ankle and the tip it stands on. */
export interface WeaverLeg {
  readonly id: string;
  /** From the first pair, 0, to the last, 3. */
  readonly pair: number;
  /** Which of the two sets that step in turn it belongs to. */
  readonly set: 0 | 1;
  readonly out: Vec3;
  readonly points: readonly [socket: Vec3, knee: Vec3, ankle: Vec3, tip: Vec3];
  readonly lengths: readonly [number, number, number];
  /** Takes each bone from where it points at rest to the axes `boneTurn` is measured in. */
  readonly rest: readonly [Quat, Quat, Quat];
}

/** The axes of a bone that points `way` in the plane its leg bends in. */
export const segmentAxes = (way: Vec3, out: Vec3): Quat => {
  const normal = normalize(cross(out, [0, 1, 0]));
  return fromBasis(way, cross(normal, way), normal);
};

/** Eight legs for somebody `h` metres tall whose hips are at `hipY`. */
export function weaverLegs(h: number, hipY: number): WeaverLeg[] {
  return SIDES.flatMap(([side, sign], s) => LEGS.map(([turn, far, knee], pair): WeaverLeg => {
    const out: Vec3 = [Math.sin(turn) * sign, 0, Math.cos(turn)];
    const at = (reach: number, y: number): Vec3 => [out[0] * reach * h, y, out[2] * reach * h - 0.02 * h];
    const points = [at(0.12, hipY * 0.93), at(0.31 * far, hipY * knee), at(0.5 * far, hipY * 0.55), at(0.59 * far, 0.004 * h)] as const;
    const ways = [0, 1, 2].map((i) => sub(points[i + 1]!, points[i]!)) as [Vec3, Vec3, Vec3];
    return {
      id: `${side}Leg${pair + 1}`, pair, set: ((pair + s) % 2) as 0 | 1, out, points,
      lengths: ways.map(length) as [number, number, number],
      rest: ways.map((way) => conjugate(segmentAxes(normalize(way), out))) as [Quat, Quat, Quat]
    };
  }));
}

/** The joint of the waist between the fore body and the abdomen. */
export const waistOf = (h: number, hipY: number): Vec3 => [0, hipY * 0.97, -0.19 * h];
