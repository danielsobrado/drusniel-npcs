import type { NpcBody } from '../NpcDna';
import { add, along, scale, type Vec3 } from '../vec';
import { HUMANOID } from './bones';
import { rigOf } from './rigOf';
import { WEAVER_SEGMENTS, waistOf, weaverLegs } from './weaver';
import type { Rig } from './Rig';

/** Arms stand off by this angle at rest, half way between hanging and raised. */
export const REST_ARM = (38 * Math.PI) / 180;
export const ARM_AXIS: Readonly<Record<'Left' | 'Right', Vec3>> = {
  Left: [Math.sin(REST_ARM), -Math.cos(REST_ARM), 0],
  Right: [-Math.sin(REST_ARM), -Math.cos(REST_ARM), 0]
};
/** Which way the palm looks at rest: at the thigh. */
export const PALM_AXIS: Readonly<Record<'Left' | 'Right', Vec3>> = {
  Left: [-Math.cos(REST_ARM), -Math.sin(REST_ARM), 0],
  Right: [Math.cos(REST_ARM), -Math.sin(REST_ARM), 0]
};
/** Legs and arms keep these shares in every race, so that turns made for one fit all. */
export const LEG = { ankle: 0.09, thigh: 0.5 } as const;
export const ARM = { upper: 0.53 } as const;
const CANON = 1.75;

export type Side = 'Left' | 'Right';
export const SIDES: readonly Side[] = ['Left', 'Right'];
export const signOf = (side: Side): 1 | -1 => (side === 'Left' ? 1 : -1);

/** Where the joints of one body are at rest, in metres, and the measures everything else is cut to. */
export interface Frame {
  readonly rig: Rig;
  readonly joints: readonly Vec3[];
  /** Size against the canonical human, along and across. */
  readonly tall: number;
  readonly wide: number;
  readonly height: number;
  readonly headHeight: number;
  readonly headCentre: Vec3;
  readonly hipY: number;
  readonly neckY: number;
  readonly torso: number;
  readonly hipX: number;
  readonly shoulder: Vec3;
  readonly ankle: number;
  readonly legLength: number;
  readonly armLength: number;
  readonly handLength: number;
  readonly footLength: number;
}

/** Lengths come from moved joints, never from scaled bones: turning a joint then never shears what hangs on it. */
export function buildFrame(body: NpcBody): Frame {
  const { height } = body;
  const tall = height / CANON;
  const wide = tall ** 0.9 * body.width;
  const headHeight = 0.144 * height * body.head;
  const neckLength = 0.037 * height * (body.neck > 1 ? 1 - (body.neck - 1) * 0.55 : 1);
  const hipY = 0.508 * height * body.legs;
  const neckY = height - headHeight - neckLength;
  const torso = neckY - hipY;
  const hipX = 0.092 * wide * body.hips;
  const shoulder: Vec3 = [0.168 * wide * body.shoulders, hipY + torso * 0.945 - 0.056 * wide, -0.014 * wide];
  const ankle = hipY * LEG.ankle;
  const legLength = hipY - ankle;
  const armLength = 0.322 * height * body.arms;
  const handLength = 0.104 * height * body.hands;
  const footLength = 0.15 * height * Math.sqrt(body.hands);
  const headCentre: Vec3 = [0, height - headHeight / 2, 0.012 * tall];

  const at = new Map<string, Vec3>();
  const spine = (share: number, z: number): Vec3 => [0, hipY + torso * share, z * wide];
  at.set('Root', [0, 0, 0]);
  at.set('Hips', spine(0.06, 0));
  at.set('Spine', spine(0.24, -0.004));
  at.set('Spine1', spine(0.42, -0.008));
  at.set('Spine2', spine(0.62, -0.012));
  at.set('Neck', spine(0.98, -0.012));
  at.set('Head', [0, height - headHeight * 0.84, -0.004 * tall]);
  const head = (x: number, y: number, z: number): Vec3 => add(headCentre, scale([x, y, z], headHeight));
  at.set('Jaw', head(0, -0.16, 0.0));
  at.set('Cape1', spine(0.9, -0.1));
  at.set('Cape2', spine(0.3, -0.15));
  at.set('Cape3', [0, hipY * 0.62, -0.2 * wide]);
  at.set('SkirtFront', spine(0.02, 0.04));
  at.set('SkirtBack', spine(0.02, -0.04));
  for (const side of SIDES) {
    const sign = signOf(side);
    const axis = ARM_AXIS[side];
    const palm = PALM_AXIS[side];
    const joint: Vec3 = [shoulder[0] * sign, shoulder[1], shoulder[2]];
    at.set(`${side}Eye`, head(0.13 * sign, 0, 0.26));
    at.set(`${side}Lid`, head(0.13 * sign, 0, 0.26));
    at.set(`${side}Shoulder`, [shoulder[0] * 0.22 * sign, shoulder[1] + 0.015 * wide, 0]);
    at.set(`${side}Arm`, joint);
    const elbow = along(joint, axis, armLength * ARM.upper);
    const wrist = along(joint, axis, armLength);
    at.set(`${side}ForeArm`, elbow);
    at.set(`${side}ForeArmTwist`, along(joint, axis, armLength * 0.76));
    at.set(`${side}Hand`, wrist);
    const finger = (down: number, front: number, inward = 0): Vec3 => add(wrist, add(add(scale(axis, down * handLength), [0, 0, front * handLength]), scale(palm, inward * handLength)));
    at.set(`${side}HandThumb1`, finger(0.16, 0.17, 0.06));
    at.set(`${side}HandThumb2`, finger(0.38, 0.33, 0.1));
    for (const [name, front, reach] of [['Index', 0.17, 1], ['Middle', 0.055, 1.05], ['Ring', -0.06, 1], ['Pinky', -0.165, 0.86]] as const) {
      at.set(`${side}Hand${name}1`, finger(0.5, front));
      at.set(`${side}Hand${name}2`, finger(0.5 + 0.23 * reach, front));
    }
    at.set(`${side}UpLeg`, [hipX * sign, hipY, 0]);
    at.set(`${side}Leg`, [hipX * sign, ankle + legLength * (1 - LEG.thigh), 0]);
    at.set(`${side}Foot`, [hipX * sign, ankle, 0]);
    at.set(`${side}ToeBase`, [hipX * sign, ankle * 0.3, footLength * 0.42]);
  }
  // The joints of a tail lie on the ground behind the hips: the first where it comes down, the others where it bends.
  if (body.form === 'coil') for (const side of SIDES) {
    at.set(`${side}Leg`, [0, 0.084 * height, -0.02 * height]);
    at.set(`${side}Foot`, [0.1 * height, 0.08 * height, -0.38 * height]);
    at.set(`${side}ToeBase`, [-0.1 * height, 0.045 * height, -0.66 * height]);
  }
  if (body.form === 'spider') {
    at.set('Abdomen', waistOf(height, hipY));
    for (const { id, points } of weaverLegs(height, hipY)) WEAVER_SEGMENTS.forEach((segment, i) => at.set(id + segment, points[i]!));
  }
  const rig = rigOf(body.form);
  return {
    rig, joints: rig.names.map((name) => at.get(name) as Vec3),
    tall, wide, height, headHeight, headCentre, hipY, neckY, torso, hipX, shoulder, ankle, legLength, armLength, handLength, footLength
  };
}

export const jointOf = (frame: Frame, name: string): Vec3 => frame.joints[frame.rig.index(name)] as Vec3;

/** Where each joint is seen from its parent, as a skeleton wants it: 3 numbers to a bone. */
export function restOffsets(joints: readonly Vec3[], { parents }: Rig = HUMANOID): Float32Array {
  return Float32Array.from(joints.flatMap((joint, bone) => {
    const parent = parents[bone] as number;
    const from = parent < 0 ? [0, 0, 0] : (joints[parent] as Vec3);
    return [joint[0] - from[0]!, joint[1] - from[1]!, joint[2] - from[2]!];
  }));
}
