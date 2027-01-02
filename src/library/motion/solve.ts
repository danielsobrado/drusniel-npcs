import { limit, reachFor } from './jointLimits';
import art from '../../config/appearance.generated.json';
import { boneIndex } from '../rig/bones';
import { ARM_AXIS, PALM_AXIS, SIDES, signOf, type Side } from '../rig/Frame';
import { NPC_BONES, NPC_PARENTS } from '../rig/bones';
import { FINGERS, fingerTurns, type Grip } from '../rig/grip';
import { HAMMER, holdTurn, type Hold } from '../rig/hold';
import { swingTwist } from '../rig/swingTwist';
import { add, along, axisAngle, clamp, conjugate, cross, dot, fromBasis, length, multiply, nlerp, normalize, rotate, scale, sub, type Quat, type Vec3 } from '../vec';
import type { ArmAt, FootAt, Stance, Turn } from './Stance';
import type { BodyForm } from '../forms';

/** Turns of all 55 bones against their parents, and how far the hips are moved, in metres. */
export interface NpcPose {
  readonly turns: Float32Array;
  readonly hip: Float32Array;
  /** Forward travel of the jaw joint in head space, in metres. */
  readonly jawSlide?: number;
}

/** What of a body changes how it moves. */
export interface Bearing {
  readonly form?: BodyForm | undefined;
  /** Where the first joint of a tail is seen from the left hip at rest, in leg lengths, and how the tail is bent. */
  readonly tail?: { readonly root: Vec3; readonly wave: readonly [number, number, number] } | undefined;
  readonly socketY?: number;
  readonly realistic?: boolean;
  readonly focus?: number;
  readonly grips?: Readonly<Record<Side,Grip | undefined>>;
  readonly holds?: Readonly<Record<Side,Hold>>;
  readonly stoop: number;
  readonly crouch: number;
  /** Radians the arms are held off by a broad body. */
  readonly berth: number;
  readonly legLength: number;
  /** Half the distance of the hip joints, in leg lengths. */
  readonly hipX: number;
  readonly eyes: Turn;
  /** 0 open to 1 closed. */
  readonly lids: number;
}

const X: Vec3 = [1, 0, 0];
const Y: Vec3 = [0, 1, 0];
const Z: Vec3 = [0, 0, 1];
const UPPER = 0.53;
const LOWER = 0.47;

export const turnOf = ([nod, turn, tilt]: Turn): Quat => multiply(axisAngle(Y, turn), multiply(axisAngle(X, nod), axisAngle(Z, tilt)));

/** Two bones that reach a point: which way each of them points. The joint between them goes toward `pole`. */
function bend(target: Vec3, pole: Vec3, first: number, second: number, hinge?:'elbow'|'knee'): { upper: Vec3; lower: Vec3; toward: Vec3 } {
  const far = hinge ? reachFor(hinge,first,second,length(target)) : clamp(length(target), Math.abs(first - second) + 0.02, (first + second) * 0.9995);
  const way = normalize(target);
  let projected=along(pole,way,-dot(pole,way));
  if (hinge && length(projected)<1e-5) {
    const fallback=Math.abs(way[2])<0.9?Z:X;
    projected=along(fallback,way,-dot(fallback,way));
  }
  const toward=normalize(projected);
  const cos = clamp((first * first + far * far - second * second) / (2 * first * far), -1, 1);
  const joint = add(scale(way, first * cos), scale(toward, first * Math.sqrt(1 - cos * cos)));
  return { upper: normalize(joint), lower: normalize(sub(scale(way, far), joint)), toward };
}

/** Turns a leg bone from hanging straight down to `way`, its knee kept toward `front`. */
function legTurn(way: Vec3, front: Vec3): Quat {
  const y = scale(way, -1);
  const z = normalize(along(front, y, -dot(front, y)));
  return fromBasis(cross(y, z), y, z);
}

/** Turns an arm bone from its rest to `way`, the inside of the elbow toward `front`. */
function armTurn(side: Side, way: Vec3, front: Vec3): Quat {
  const axis = ARM_AXIS[side];
  const f = normalize(along(front, way, -dot(front, way)));
  return multiply(fromBasis(way, f, cross(way, f)), conjugate(fromBasis(axis, Z, cross(axis, Z))));
}

/** From a stance to the turn of every bone, for one body. */
export function solve(stance: Stance, bearing: Bearing, jawArc = 0.17): NpcPose {
  const world = new Map<string, Quat>();
  const { stoop, crouch, berth } = bearing;
  const root: Quat = [0, 0, 0, 1];
  world.set('Root', root);
  const hips = turnOf([stance.hipTurn[0] + stoop * 0.12 + crouch * 0.2, stance.hipTurn[1], stance.hipTurn[2]]);
  const [nod, turn, tilt] = stance.chest;
  const chest = turnOf([nod + stoop * 0.7 + crouch * 0.55, turn, tilt]);
  world.set('Hips', hips);
  world.set('Spine', nlerp(hips, chest, 0.3));
  world.set('Spine1', nlerp(hips, chest, 0.65));
  world.set('Spine2', chest);
  // The head stays level: it takes back what the trunk leans, but not all of a bent back.
  const bowed = nod * 0.12 + stoop * 0.26;
  const head = turnOf(bearing.realistic ? [limit('head',stance.head[0]+bowed),limit('yaw',stance.head[1]),limit('roll',stance.head[2])] : [stance.head[0] + bowed, stance.head[1], stance.head[2]]);
  // Progressive neck swing-twist: distribute axial yaw (0.45) and pitch/roll swing (0.38) cleanly across Neck and Head.
  const headDelta = multiply(conjugate(chest), head);
  const { swing: neckSwing, twist: neckTwist } = swingTwist(headDelta, Y);
  world.set('Neck', multiply(chest, multiply(nlerp(root, neckSwing, 0.38), nlerp(root, neckTwist, 0.45))));
  world.set('Head', head);
  world.set('Jaw', multiply(head, axisAngle(X, (stance.jaw ?? 0) * jawArc)));
  const eyes = turnOf(bearing.eyes);
  for (const side of SIDES) {
    world.set(`${side}Eye`, multiply(head,bearing.focus ? multiply(eyes,axisAngle(Y,-signOf(side)*bearing.focus)) : eyes));
    world.set(`${side}Lid`, multiply(head, axisAngle(X, bearing.lids * art.face.lidArc + bearing.eyes[0] * 0.5 * (1 - bearing.lids))));
  }

  // A broad body lies higher.
  const lifted = ((stance.over ?? 0) / (Math.PI / 2)) * berth * 0.4;
  let hip: Vec3 = [stance.hip[0], stance.hip[1] - crouch * 0.42, stance.hip[2] - crouch * 0.12 - stoop * 0.05 + lifted];
  if (bearing.realistic) {
    let ceiling=hip[1];
    for (const side of SIDES) {
      const sign=signOf(side), foot=stance.feet[side];
      const offset=rotate(hips,[sign*bearing.hipX,bearing.socketY??0,0]);
      const dx=sign*(bearing.hipX+foot.at[0])-hip[0]-offset[0];
      const dz=foot.at[2]-hip[2]-offset[2];
      const maxY=foot.at[1]-1-offset[1]+(bearing.socketY??0)+Math.sqrt(Math.max(0,.985**2-dx*dx-dz*dz));
      const gap=Math.max(0,.08-Math.abs(ceiling-maxY));
      ceiling=Math.min(ceiling,maxY)-gap*gap/.32;
    }
    hip=[hip[0],ceiling,hip[2]];
  }
  let [ahead, behind] = [0.02, 0.02];
  for (const side of SIDES) {
    const { upper } = leg(world, side, stance.feet[side], hip, hips, bearing);
    const swing = Math.atan2(upper[2], -upper[1]);
    ahead = Math.max(ahead, swing);
    behind = Math.max(behind, -swing);
    arm(world, side, stance.arms[side], chest, berth, stoop, bearing.grips?.[side],bearing.realistic,bearing.holds?.[side]);
  }
  if (bearing.tail) trail(world, bearing.tail, hip[1]);
  const wind = stance.wind ?? 0;
  world.set('SkirtFront', axisAngle(X, -ahead * 0.92));
  world.set('SkirtBack', axisAngle(X, behind * 0.8 + wind * 0.1));
  // A cloak hangs from the shoulders, straight down whatever the back does.
  world.set('Cape1', nlerp(chest, axisAngle(X, wind * 0.35 + behind * 0.1), 0.6));
  world.set('Cape2', axisAngle(X, wind * 0.62 + behind * 0.32));
  world.set('Cape3', axisAngle(X, wind * 0.8 + behind * 0.5));

  const turns = new Float32Array(NPC_BONES.length * 4);
  NPC_BONES.forEach((name, bone) => {
    const parent = NPC_PARENTS[bone] as number;
    const own = world.get(name) ?? root;
    turns.set(parent < 0 ? own : multiply(conjugate(world.get(NPC_BONES[parent] as string) ?? root), own), bone * 4);
  });
  if (stance.over) turns.set(axisAngle(X, -stance.over));
  return { turns, hip: Float32Array.from(hip, (value) => value * bearing.legLength) };
}

/** Lays a tail out: however low the hips are, it comes down behind them on the ground, and bends from joint to joint. */
function trail(world: Map<string, Quat>, { root, wave }: NonNullable<Bearing['tail']>, hipY: number): void {
  const reach = Math.hypot(root[1], root[2]);
  const back = Math.acos(clamp((-root[1] + hipY) / reach, 0, 1)) - Math.atan2(-root[2], -root[1]);
  for (const side of SIDES) {
    world.set(`${side}UpLeg`, axisAngle(X, back));
    ['Leg', 'Foot', 'ToeBase'].forEach((bone, joint) => world.set(`${side}${bone}`, axisAngle(Y, wave[joint]!)));
  }
}

function leg(world: Map<string, Quat>, side: Side, foot: FootAt, hip: Vec3, hips: Quat, { form, hipX, realistic, socketY=0 }: Bearing): { upper: Vec3 } {
  const sign = signOf(side);
  const joint = sub(rotate(hips, [hipX * sign, socketY, 0]), [hipX * sign, socketY, 0]);
  const target = sub(add([foot.at[0] * sign, foot.at[1] - 1, foot.at[2]], [0, 0, 0]), add(hip, joint));
  const out = foot.out * sign;
  const front: Vec3 = normalize([Math.sin(out) * 1.1, 0, 1]);
  const { upper, lower, toward } = bend(target, front, 0.5, 0.5,realistic ? "knee":undefined);
  const plane = cross(normalize(target),toward);
  world.set(`${side}UpLeg`, legTurn(upper, realistic ? cross(plane,upper) : front));
  world.set(`${side}Leg`, legTurn(lower, realistic ? cross(plane,lower) : front));
  // The tips of eight legs are moved and never turned.
  const flat: Quat = form ? [0, 0, 0, 1] : multiply(axisAngle(Z,foot.roll ?? 0), axisAngle(Y, out));
  world.set(`${side}Foot`, multiply(flat, axisAngle(X, foot.pitch)));
  // Toes stay flat on the ground while the heel comes up.
  world.set(`${side}ToeBase`, multiply(flat, axisAngle(X, Math.min(foot.pitch, 0) + Math.max(0, foot.pitch) * 0.2)));
  return { upper };
}

function arm(world: Map<string, Quat>, side: Side, at: ArmAt, chest: Quat, berth: number, stoop: number, grip?: Grip, realistic=false, hold?: Hold): void {
  const sign = signOf(side);
  const hangs = clamp(-at.reach[1]);
  const mirrored = (v: Vec3): Vec3 => [v[0] * sign, v[1], v[2]];
  // Arms that hang go straight down from a bent back.
  const base = nlerp(chest, turnOf([0, 0, 0]), at.grasp === 'free' ? stoop * 0.6 : 0);
  const goal = rotate(base, mirrored([at.reach[0] + berth * hangs, at.reach[1], at.reach[2]]));
  const reach = at.lift ? along(goal,Y,at.lift) : goal;
  const { upper, lower, toward } = bend(reach, rotate(base, mirrored(at.pole)), UPPER, LOWER,realistic?'elbow':undefined);
  const front = scale(toward, -1);
  const upperTurn = armTurn(side, upper, front);
  const lowerFront = normalize(sub(scale(front, dot(upper, lower)), scale(upper, dot(front, lower))));
  const lowerTurn = armTurn(side, lower, lowerFront);
  // Couple shoulder/clavicle lift with vertical reach and high overhead abduction (> 0.25) without perturbing tool-contact poses.
  const overhead = at.lift === undefined ? clamp(upper[1] - 0.25, 0, 0.75) * 0.22 : 0;
  const elev = clamp(at.reach[1] + 0.35, 0, 0.6) * 0.5 + overhead;
  world.set(`${side}Shoulder`, multiply(chest, axisAngle(Z, sign * elev)));
  world.set(`${side}Arm`, upperTurn);
  world.set(`${side}ForeArm`, lowerTurn);
  let hand = at.wrist === undefined ? lowerTurn : multiply(lowerTurn,turnOf([limit('wrist',at.wrist),0,sign*limit('deviation',at.wrist*.25)]));
  if (at.grasp === 'carry') hand = multiply(axisAngle(Y, Math.atan2(rotate(chest, Z)[0], rotate(chest, Z)[2]) + (at.aside ?? 0)), holdTurn(side, hold));
  else if (at.grasp === 'swing') hand = multiply(lowerTurn, multiply(conjugate(armTurn(side, Z, Y)), holdTurn(side)));
  else if (at.grasp === 'flat') hand = multiply(chest, flatHand(side));
  if (at.toolPitch !== undefined) hand = multiply(axisAngle(X,at.toolPitch),holdTurn(side));
  if (at.swing) hand = multiply(axisAngle(X,at.swing),hand);
  if (at.strike) {
    const angle = Math.atan2(HAMMER.axis[2], -HAMMER.axis[1]);
    hand = nlerp(hand,multiply(axisAngle(X,angle),holdTurn(side)),at.strike);
  }
  world.set(`${side}Hand`, hand);
  // Extract wrist-relative axial twist around the forearm longitudinal axis (-Y) so tool grips never shear the elbow.
  const wristDelta = multiply(conjugate(lowerTurn), hand);
  const { twist } = swingTwist(wristDelta, [0, -1, 0]);
  world.set(`${side}ForeArmTwist`, multiply(lowerTurn, nlerp([0, 0, 0, 1], twist, 0.55)));
  fingers(world, side, hand, at.curl, grip,realistic);
}

/** A hand laid against the other, its fingers up. */
function flatHand(side: Side): Quat {
  const up = normalize([-0.04 * signOf(side), 0.86, 0.5]);
  const inward: Vec3 = normalize(along([-signOf(side), 0, 0], up, -(-signOf(side) * up[0])));
  const rest = fromBasis(ARM_AXIS[side], PALM_AXIS[side], cross(ARM_AXIS[side], PALM_AXIS[side]));
  return multiply(fromBasis(up, inward, cross(up, inward)), conjugate(rest));
}

function fingers(world: Map<string, Quat>, side: Side, hand: Quat, curl: number, grip?: Grip, realistic=false): void {
  const turns = fingerTurns(side, curl, grip, realistic);
  for (const name of FINGERS) turns[name].forEach((turn, link) => world.set(`${side}Hand${name}${link + 1}`, multiply(hand, turn)));
}

/** Writes how fingers are turned in hands that close, 0 open to 1 a fist, into the turns of a whole skeleton. */
export function curlFingers(turns: Float32Array, curl: number): void {
  for (const side of ['Left', 'Right'] as const) {
    const world = new Map<string, Quat>();
    fingers(world, side, [0, 0, 0, 1], curl);
    for (const finger of FINGERS) {
      const [first, second] = [world.get(`${side}Hand${finger}1`)!, world.get(`${side}Hand${finger}2`)!];
      turns.set(first, boneIndex(`${side}Hand${finger}1`) * 4);
      turns.set(multiply(conjugate(first), second), boneIndex(`${side}Hand${finger}2`) * 4);
    }
  }
}
