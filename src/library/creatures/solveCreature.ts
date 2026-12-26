import type { NpcPose } from '../motion/solve';
import { SIDES, signOf, type Side } from '../rig/Frame';
import { add, axisAngle, clamp, conjugate, cross, dot, fromBasis, along, length, lerp, multiply, nlerp, normalize, rotate, sub, IDENTITY, type Quat, type Vec3 } from '../vec';
import type { CreatureFrame } from './CreatureFrame';
import { TAIL_BONES } from './creatureRig';
import type { Foot, PawAt } from './gaits';

/** What a body does at one moment. Lengths are in leg lengths, turns in radians from how it stands. */
export interface Bearing {
  readonly drop: number;
  readonly ahead: number;
  /** Off the ground, legs and all. */
  readonly up: number;
  /** Nose down, to the left side, to its left. */
  readonly pitch: number;
  readonly roll: number;
  readonly yaw: number;
  /** The back drawn up between shoulders and haunches. */
  readonly flex: number;
  readonly neck: number;
  readonly head: number;
  readonly turn: number;
  readonly tilt: number;
  readonly jaw: number;
  /** Forward, or laid back below 0. */
  readonly ears: number;
  readonly tail: number;
  readonly wag: number;
  /** Wings: 1 folded, 0 spread. */
  readonly fold: number;
  readonly flap: number;
  readonly paws: Readonly<Record<Foot, PawAt>>;
}

const X: Vec3 = [1, 0, 0];
const Y: Vec3 = [0, 1, 0];
const Z: Vec3 = [0, 0, 1];
const nod = (angle: number): Quat => axisAngle(X, angle);

/** Which way something points as one looks at the creature from its side. */
const slope = (from: Vec3, to: Vec3): number => Math.atan2(to[2] - from[2], to[1] - from[1]);
const span = (from: Vec3, to: Vec3): number => Math.hypot(to[1] - from[1], to[2] - from[2]);

interface Limb {
  /** Names of its bones from the body down: two that are solved, the shank and the paw. */
  readonly bones: readonly [string, string, string, string];
  readonly rest: readonly [Vec3, Vec3, Vec3, Vec3];
  /** Which way the joint in the middle goes: knees ahead, elbows back. */
  readonly bends: 1 | -1;
  readonly foot: Foot;
}

/** From a bearing to the turn of every bone. Legs are solved from the paw up: shank first, then thigh and shin to reach it. */
export class CreatureSolver {
  private readonly limbs: readonly Limb[];
  private readonly folded: ReadonlyMap<string, Quat>;

  public constructor(private readonly frame: CreatureFrame) {
    const limb = (side: Side, names: readonly [string, string, string, string], bends: 1 | -1, foot: 'Hind' | 'Front'): Limb => {
      const bones = names.map((name) => `${side}${name}`) as unknown as Limb['bones'];
      return { bones, rest: bones.map(frame.at) as unknown as Limb['rest'], bends, foot: `${side}${foot}` };
    };
    this.limbs = SIDES.flatMap((side) => [
      limb(side, ['Thigh', 'Shin', 'Hock', 'HindPaw'], 1, 'Hind'),
      ...(frame.fourLegs ? [limb(side, ['UpperArm', 'ForeArm', 'Carpus', 'FrontPaw'], -1, 'Front')] : [])
    ]);
    this.folded = foldedWings(frame);
  }

  public solve(bearing: Bearing): NpcPose {
    const { frame } = this;
    const { rig, legLength } = frame;
    const world = this.trunk(bearing);
    const hip: Vec3 = [0, (bearing.up - bearing.drop) * legLength, bearing.ahead * legLength];
    this.neck(world, bearing);
    this.tail(world, bearing);
    this.wings(world, bearing);
    for (const limb of this.limbs) this.leg(world, limb, bearing, hip);

    const turns = new Float32Array(rig.names.length * 4);
    rig.names.forEach((name, bone) => {
      const parent = rig.parents[bone]!;
      const own = world.get(name) ?? (parent < 0 ? IDENTITY : world.get(rig.names[parent]!)!);
      world.set(name, own);
      turns.set(parent < 0 ? own : multiply(conjugate(world.get(rig.names[parent]!)!), own), bone * 4);
    });
    return { turns, hip: Float32Array.from(hip) };
  }

  private trunk({ pitch, roll, yaw, flex }: Bearing): Map<string, Quat> {
    const turned = (more: number, share: number): Quat => multiply(axisAngle(Y, yaw * share), multiply(nod(pitch + more), axisAngle(Z, roll * share)));
    return new Map<string, Quat>([
      ['Root', IDENTITY], ['Hips', turned(-flex, 1)], ['Spine', turned(-flex * 0.4, 0.4)], ['Spine1', turned(flex * 0.3, -0.3)], ['Chest', turned(flex * 0.75, -0.8)]
    ]);
  }

  private neck(world: Map<string, Quat>, { neck, head, turn, tilt, jaw, ears, pitch, flex }: Bearing): void {
    const chest = world.get('Chest')!;
    // The head keeps its own bearing whatever the trunk does.
    const steady = pitch + flex * 0.75;
    const at = (bow: number, look: number): Quat => multiply(axisAngle(Y, turn * look), nod(bow));
    world.set('Neck', nlerp(chest, at(neck * 0.62 + steady * 0.4, 0.26), 0.8));
    world.set('Neck1', at(neck * 0.9 + steady * 0.15, 0.58));
    const skull = multiply(at(neck * 0.62 + head, 1), axisAngle(Z, tilt));
    world.set('Head', skull);
    world.set('Jaw', multiply(skull, nod(jaw * 0.62)));
    for (const side of SIDES) world.set(`${side}Ear`, multiply(skull, multiply(axisAngle(Y, ears * 0.35 * signOf(side)), nod(ears))));
  }

  private tail(world: Map<string, Quat>, { tail, wag }: Bearing): void {
    const hips = world.get('Hips')!;
    TAIL_BONES.forEach((name, i) => {
      const share = (i + 1) / TAIL_BONES.length;
      world.set(name, multiply(hips, multiply(axisAngle(Y, wag * share * 1.5), nod(tail * lerp(0.45, 1, share)))));
    });
  }

  private wings(world: Map<string, Quat>, { fold, flap }: Bearing): void {
    if (this.folded.size === 0) return;
    const chest = world.get('Chest')!;
    for (const side of SIDES) {
      const sign = signOf(side);
      // The hand comes after the arm: down first at the shoulder, last at the tips.
      const beat = (share: number): Quat => axisAngle(Z, flap * share * sign);
      const set = (name: string, share: number): void => {
        const bone = `${side}Wing${name}`;
        world.set(bone, multiply(chest, multiply(nlerp(IDENTITY, this.folded.get(bone)!, fold), beat(share))));
      };
      set('Arm', 0.85);
      set('ForeArm', 1.05);
      set('Hand', 1.1);
      for (const n of [1, 2, 3]) {
        set(`${n}a`, 1.2);
        set(`${n}b`, 0.8);
      }
    }
  }

  /** Where a joint is, from the hips down a row of bones that are already turned. */
  private place(world: ReadonlyMap<string, Quat>, bones: readonly string[], hip: Vec3): Vec3 {
    const { at } = this.frame;
    let here = add(at('Hips'), hip);
    bones.slice(1).forEach((bone, i) => {
      here = add(here, rotate(world.get(bones[i]!)!, sub(at(bone), at(bones[i]!))));
    });
    return here;
  }

  private leg(world: Map<string, Quat>, { bones, rest, bends, foot }: Limb, { paws, up }: Bearing, hip: Vec3): void {
    const { legLength } = this.frame;
    const { y, z, fold, pitch } = paws[foot];
    const paw: Vec3 = [rest[3][0], rest[3][1] + (y + up) * legLength + Math.sin(clamp(pitch, 0, 1.2)) * rest[3][1] * 0.35, rest[3][2] + z * legLength];
    const hock = add(paw, rotate(nod(fold), sub(rest[2], rest[3])));
    let root: Vec3;
    if (bends === 1) root = this.place(world, ['Hips', bones[0]], hip);
    else {
      // The shoulder blade glides along the ribs with the leg.
      const blade = bones[0].replace('UpperArm', 'Scapula');
      world.set(blade, multiply(world.get('Chest')!, nod(clamp(-z * 0.5, -0.3, 0.3))));
      root = this.place(world, ['Hips', 'Spine', 'Spine1', 'Chest', blade, bones[0]], hip);
    }
    const [first, second] = [span(rest[0], rest[1]), span(rest[1], rest[2])];
    const far = clamp(span(root, hock), Math.abs(first - second) * 1.02 + 1e-4, (first + second) * 0.9995);
    const opened = Math.acos(clamp((first * first + far * far - second * second) / (2 * first * far), -1, 1));
    const way = slope(root, hock);
    // Down is half a turn, and ahead is less than that.
    const upper = way - opened * bends;
    const knee: Vec3 = [0, root[1] + Math.cos(upper) * first, root[2] + Math.sin(upper) * first];
    const end: Vec3 = [0, root[1] + Math.cos(way) * far, root[2] + Math.sin(way) * far];
    world.set(bones[0], nod(upper - slope(rest[0], rest[1])));
    world.set(bones[1], nod(slope(knee, end) - slope(rest[1], rest[2])));
    world.set(bones[2], nod(fold));
    world.set(bones[3], nod(pitch));
  }

  /** How far ahead a front paw lies when the trunk has come down by `drop` and the elbow rests on the ground. */
  public layFront(drop: number): number {
    const { at, legLength, tall, fourLegs } = this.frame;
    if (!fourLegs) return 0;
    const [shoulder, elbow, carpus, paw] = ['LeftUpperArm', 'LeftForeArm', 'LeftCarpus', 'LeftFrontPaw'].map(at) as [Vec3, Vec3, Vec3, Vec3];
    const ground = tall * 0.045;
    const flat = (way: number, fall: number): number => Math.sqrt(Math.max(0, way * way - fall * fall));
    const back = flat(span(shoulder, elbow), shoulder[1] - drop * legLength - ground);
    const ahead = flat(span(elbow, carpus), 0) + (carpus[1] - paw[1]);
    return (shoulder[2] - back + ahead - paw[2]) / legLength;
  }

  /** The turn of the neck at which the mouth is just above the ground. */
  public reachGround(bearing: Bearing): number {
    const { at, onHead, tall } = this.frame;
    const mouth = onHead([0, -0.1, 0.92]);
    const height = (neck: number): number => {
      const world = this.trunk(bearing);
      this.neck(world, { ...bearing, neck });
      const head = this.place(world, ['Hips', 'Spine', 'Spine1', 'Chest', 'Neck', 'Neck1', 'Head'], [0, 0, 0]);
      return head[1] + rotate(world.get('Head')!, sub(mouth, at('Head')))[1];
    };
    let best = 0;
    // Lower with every step until it touches or gets no lower.
    for (let angle = 0; angle <= 2.6; angle += 0.05) {
      if (height(angle) > height(best)) break;
      best = angle;
      if (height(angle) < tall * 0.03) break;
    }
    return best;
  }
}

/** Turns that lay a spread wing against the body: arm back, forearm ahead, fingers back like a closed fan. */
function foldedWings({ rig, at, tips }: CreatureFrame): Map<string, Quat> {
  const folded = new Map<string, Quat>();
  if (!rig.names.includes('LeftWingArm')) return folded;
  for (const side of SIDES) {
    const sign = signOf(side);
    const bone = (name: string): string => `${side}Wing${name}`;
    const lay = (name: string, end: Vec3, way: Vec3, over = 1): void => {
      const rest = normalize(sub(end, at(bone(name))));
      const to = normalize([way[0] * sign, way[1], way[2]]);
      const [above, outside] = [square(Y, rest), square([sign * over, 0.25, 0], to)];
      folded.set(bone(name), multiply(fromBasis(to, outside, cross(to, outside)), conjugate(fromBasis(rest, above, cross(rest, above)))));
    };
    // The upper arm rolls the other way, so that the sail hangs down from all of it.
    lay('Arm', at(bone('ForeArm')), [0.14, 0.03, -1], -1);
    lay('ForeArm', at(bone('Hand')), [0.08, 0.16, 1]);
    lay('Hand', tips[side][1], [0.05, 0.02, -1]);
    tips[side].forEach((tip, i) => {
      const way: Vec3 = [0.05, 0.06 - i * 0.07, -1];
      lay(`${i + 1}a`, at(bone(`${i + 1}b`)), way);
      lay(`${i + 1}b`, tip, [way[0] - 0.04, way[1] - 0.06, way[2]]);
    });
  }
  return folded;
}

const square = (v: Vec3, to: Vec3): Vec3 => {
  const flat = along(v, to, -dot(v, to));
  return length(flat) > 1e-4 ? normalize(flat) : normalize(along(X, to, -dot(X, to)));
};
