import * as THREE from 'three/webgpu';
import type { TabId } from '../config/labConfig';
import type { NpcObject } from '../library/three/index';
import { buildFrame, type Frame } from '../library/rig/Frame';
import { WEAVER_LEGS } from '../library/rig/weaver';

/** A control of the inspector that a drag along one axis sets. `turn` is -1 where dragging down makes more. */
export interface Pull {
  readonly control: string;
  readonly turn?: -1;
}

export interface Zone {
  readonly id: string;
  readonly label: string;
  readonly tab: TabId;
  /** The control that shows what is worn there. */
  readonly slot: string;
  readonly across: Pull | null;
  readonly up: Pull | null;
}

/** A round-ended rod between two points that ride on bones. */
interface Capsule {
  readonly zone: Zone;
  readonly from: Anchor;
  readonly to: Anchor;
  readonly radius: number;
}

interface Anchor {
  readonly bone: number;
  /** From the bone's joint, in metres at rest. */
  readonly offset: THREE.Vector3;
}

const zone = (id: string, label: string, tab: TabId, slot: string, across: string | null, up: string | null, turn?: -1): Zone => ({
  id, label, tab, slot, across: across === null ? null : { control: across }, up: up === null ? null : { control: up, ...(turn ? { turn } : {}) }
});

const HEAD = zone('head', 'Head', 'face', 'wear-head', 'face-width', 'body-head');
const CHEST = zone('chest', 'Shoulders', 'body', 'wear-top', 'body-shoulders', 'body-muscle');
const BELLY = zone('belly', 'Belly', 'body', 'wear-waist', 'body-build', 'body-belly');
const HIPS = zone('hips', 'Hips', 'body', 'wear-over', 'body-hips', 'body-height');
const LEGS = zone('legs', 'Legs', 'body', 'wear-legs', 'body-width', 'body-legs');
const ARMS = zone('arms', 'Arms', 'body', 'wear-top', 'body-muscle', 'body-arms', -1);
const HANDS = zone('hands', 'Hands', 'body', 'wear-right', 'body-hands', null);
const FEET = zone('feet', 'Feet', 'body', 'wear-feet', 'body-hands', null);
const HAIR = zone('hair', 'Hair', 'face', 'wear-head', null, 'hair-volume');
const EYES = zone('eyes', 'Eyes', 'face', 'wear-head', 'face-eyes', 'face-brow');
const NOSE = zone('nose', 'Nose', 'face', 'wear-head', 'face-noseWidth', 'face-nose');
const MOUTH = zone('mouth', 'Mouth', 'face', 'wear-head', 'face-mouth', 'face-lips');
const CHIN = zone('chin', 'Chin', 'face', 'wear-head', 'face-jaw', 'face-chin', -1);
const CHEEKS = zone('cheeks', 'Cheeks', 'face', 'wear-head', 'face-width', 'face-cheeks');
const EARS = zone('ears', 'Ears', 'face', 'wear-head', 'face-earSpread', 'face-ears');

/** Finer or coarser: a whole head from afar, its features from close by. */
function capsulesOf(frame: Frame, close: boolean, spider: boolean): Capsule[] {
  const { headHeight: h, headCentre, wide, joints } = frame;
  const headJoint = joints[frame.rig.index('Head')]!;
  const head = (x: number, y: number, z: number): Anchor => ({ bone: frame.rig.index('Head'), offset: new THREE.Vector3(headCentre[0] + x * h - headJoint[0], headCentre[1] + y * h - headJoint[1], headCentre[2] + z * h - headJoint[2]) });
  const at = (bone: string): Anchor => ({ bone: frame.rig.index(bone), offset: new THREE.Vector3() });
  const rod = (of: Zone, from: Anchor, to: Anchor, radius: number): Capsule => ({ zone: of, from, to, radius });
  const face = close ? [
    rod(HAIR, head(0, 0.26, -0.12), head(0, 0.05, -0.2), h * 0.34),
    ...[-1, 1].flatMap((side) => [
      rod(EYES, head(0.13 * side, 0.03, 0.27), head(0.13 * side, 0.1, 0.28), h * 0.09),
      rod(CHEEKS, head(0.24 * side, -0.08, 0.16), head(0.22 * side, -0.18, 0.16), h * 0.12),
      rod(EARS, head(0.37 * side, 0.04, -0.02), head(0.37 * side, -0.08, 0), h * 0.09)
    ]),
    rod(NOSE, head(0, 0, 0.35), head(0, -0.1, 0.4), h * 0.08),
    rod(MOUTH, head(-0.07, -0.24, 0.31), head(0.07, -0.24, 0.31), h * 0.07),
    rod(CHIN, head(-0.12, -0.38, 0.17), head(0.12, -0.38, 0.17), h * 0.12)
  ] : [rod(HEAD, head(0, 0.12, 0), head(0, -0.18, 0.03), h * 0.42)];
  const limbs = ['Left', 'Right'].flatMap((side) => [
    rod(ARMS, at(`${side}Arm`), at(`${side}ForeArm`), wide * 0.075),
    rod(ARMS, at(`${side}ForeArm`), at(`${side}Hand`), wide * 0.065),
    rod(HANDS, at(`${side}Hand`), at(`${side}HandMiddle2`), wide * 0.065),
    ...(spider ? [] : [
      rod(LEGS, at(`${side}UpLeg`), at(`${side}Leg`), wide * 0.1),
      rod(LEGS, at(`${side}Leg`), at(`${side}Foot`), wide * 0.085),
      rod(FEET, at(`${side}Foot`), at(`${side}ToeBase`), wide * 0.07)
    ])
  ]);
  const under = spider ? [
    ...WEAVER_LEGS.flatMap((leg) => [rod(LEGS, at(`${leg}Femur`), at(`${leg}Tibia`), wide * 0.07), rod(LEGS, at(`${leg}Tibia`), at(`${leg}Tarsus`), wide * 0.05)]),
    rod(HIPS, at('Hips'), at('Abdomen'), wide * 0.2)
  ] : [rod(HIPS, at('LeftUpLeg'), at('RightUpLeg'), wide * 0.13)];
  return [...face, ...limbs,
    rod(CHEST, at('LeftArm'), at('RightArm'), wide * 0.1), rod(CHEST, at('Spine2'), { bone: frame.rig.index('Neck'), offset: new THREE.Vector3(0, -0.06 * wide, 0) }, wide * 0.115),
    rod(BELLY, at('Spine'), at('Spine1'), wide * 0.155), ...under];
}

/** Farther than this from an arm, in squared radii, something is held and not worn. */
const HELD = 4;

/** Where one can take hold of somebody. Rides on the skeleton, so it is where the body is seen, whatever it does. */
export class BodyZones {
  private readonly capsules: readonly Capsule[];
  private readonly rest: readonly (readonly [THREE.Vector3, THREE.Vector3])[];
  private readonly from = new THREE.Vector3();
  private readonly to = new THREE.Vector3();
  private readonly onRay = new THREE.Vector3();
  private readonly onRod = new THREE.Vector3();

  public constructor(private readonly npc: NpcObject, close: boolean) {
    const frame = buildFrame(npc.dna.body);
    this.capsules = capsulesOf(frame, close, npc.dna.body.form === 'spider');
    const still = ({ bone, offset }: Anchor): THREE.Vector3 => new THREE.Vector3(...frame.joints[bone]!).add(offset);
    this.rest = this.capsules.map(({ from, to }) => [still(from), still(to)] as const);
  }

  public get zones(): readonly Zone[] {
    return [...new Set(this.capsules.map(({ zone: of }) => of))];
  }

  /** What a ray meets first. */
  public hit(ray: THREE.Ray): Zone | null {
    let best: Zone | null = null;
    let nearest = Infinity;
    for (const { zone: of, from, to, radius } of this.capsules) {
      const apart = ray.distanceSqToSegment(this.place(from, this.from), this.place(to, this.to), this.onRay, this.onRod);
      if (apart > radius * radius) continue;
      const depth = this.onRay.distanceTo(ray.origin) - Math.sqrt(radius * radius - apart);
      if (depth < nearest) [nearest, best] = [depth, of];
    }
    return best;
  }

  /** The middle of a zone in the world, on the side of positive x where there are two. */
  public middle(of: Zone, into: THREE.Vector3): THREE.Vector3 {
    const capsule = this.capsules.find((entry) => entry.zone === of);
    if (!capsule) return into.setFromMatrixPosition(this.npc.matrixWorld);
    return this.place(capsule.from, into).add(this.place(capsule.to, this.to)).multiplyScalar(0.5);
  }

  /**
   * The zone each vertex lies in, as an index into `zones`, by the body at rest. What an arm carries lies in none:
   * that is the number after the last. `onArm` tells whether a vertex goes with an arm.
   */
  public zonesOf(position: ArrayLike<number>, onArm: (vertex: number) => boolean): Uint8Array {
    const { zones } = this;
    const arms = this.capsules.map(({ zone: of }) => of === ARMS || of === HANDS);
    const place = this.capsules.map(({ zone: of }) => zones.indexOf(of));
    const result = new Uint8Array(position.length / 3);
    const rods = this.rest.map(([a, b], i) => {
      const [dx, dy, dz] = [b.x - a.x, b.y - a.y, b.z - a.z];
      return { ax: a.x, ay: a.y, az: a.z, dx, dy, dz, long: Math.max(1e-9, dx * dx + dy * dy + dz * dz), thick: this.capsules[i]!.radius ** 2 };
    });
    for (let v = 0; v < result.length; v += 1) {
      const [x, y, z] = [position[v * 3]!, position[v * 3 + 1]!, position[v * 3 + 2]!];
      const arm = onArm(v);
      let least = arm ? HELD : Infinity;
      result[v] = zones.length;
      for (let i = 0; i < rods.length; i += 1) {
        if (arm && !arms[i]) continue;
        const { ax, ay, az, dx, dy, dz, long, thick } = rods[i]!;
        const share = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy + (z - az) * dz) / long));
        const far = ((x - ax - dx * share) ** 2 + (y - ay - dy * share) ** 2 + (z - az - dz * share) ** 2) / thick;
        if (far < least) {
          least = far;
          result[v] = place[i]!;
        }
      }
    }
    return result;
  }

  private place({ bone, offset }: Anchor, into: THREE.Vector3): THREE.Vector3 {
    return into.copy(offset).applyMatrix4((this.npc.bones[bone] as THREE.Bone).matrixWorld);
  }
}

