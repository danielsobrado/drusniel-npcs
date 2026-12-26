import { SIDES, signOf, type Side } from '../rig/Frame';
import type { Rig } from '../rig/Rig';
import { add, along, lerp, rotate, scale, axisAngle, sub, length, type Quat, type Vec3 } from '../vec';
import type { CreatureDna } from './CreatureDna';
import { TAIL_BONES, creatureRig, type CreatureModule } from './creatureRig';

const X: Vec3 = [1, 0, 0];
const rad = (degrees: number): number => (degrees * Math.PI) / 180;

/** The points of a wing beside those that bones turn about: its three tips. */
export type WingTips = Readonly<Record<Side, readonly [Vec3, Vec3, Vec3]>>;

/** Where the joints of one creature are at rest, in metres: on straight legs, wings spread, looking along +z. */
export interface CreatureFrame {
  readonly rig: Rig;
  readonly joints: readonly Vec3[];
  readonly at: (bone: string) => Vec3;
  readonly tall: number;
  readonly deep: number;
  readonly long: number;
  /** Half the width of the chest. */
  readonly half: number;
  readonly headLength: number;
  /** From the head's own measure, in head lengths, to metres. */
  readonly onHead: (p: Vec3) => Vec3;
  readonly headTurn: Quat;
  readonly tailTip: Vec3;
  readonly tips: WingTips;
  readonly fourLegs: boolean;
  /** From the thigh to the paw, stretched as at rest. */
  readonly legLength: number;
}

/** Lengths come from moved joints, never from scaled bones, just as with people. */
export function buildCreatureFrame({ body, form }: Pick<CreatureDna, 'body' | 'form'>): CreatureFrame {
  const tall = body.height;
  const deep = body.chest * tall;
  const long = body.length * tall;
  const half = (body.width * tall) / 2;
  const fourLegs = form.stands === 'four';
  const winged = body.wings > 0.05;
  const modules: CreatureModule[] = ['spine', 'hind', ...(fourLegs ? ['front' as const] : []), 'tail', ...(winged ? ['wings' as const] : [])];
  const rig = creatureRig(modules);
  const at = new Map<string, Vec3>();
  const back = tall - deep * 0.3;
  at.set('Root', [0, 0, 0]);
  at.set('Hips', [0, back, -long * 0.42]);
  at.set('Spine', [0, back, -long * 0.2]);
  at.set('Spine1', [0, back, long * 0.06]);
  at.set('Chest', [0, back, long * 0.28]);
  const neckRise = rad(body.neckRise);
  const neckWay: Vec3 = [0, Math.sin(neckRise), Math.cos(neckRise)];
  const root: Vec3 = [0, tall - deep * 0.32, long * 0.44];
  const reach = body.neck * tall;
  at.set('Neck', root);
  at.set('Neck1', along(root, neckWay, reach * 0.5));
  at.set('Head', along(root, neckWay, reach));
  const headLength = body.head * tall;
  const headTurn = axisAngle(X, rad(body.nod));
  const onHead = (p: Vec3): Vec3 => add(at.get('Head') as Vec3, rotate(headTurn, scale(p, headLength)));
  at.set('Jaw', onHead([0, -0.09, (1 - body.muzzle) * 0.42]));

  const hock = body.hock * tall;
  const pawY = (form.foot === 'hoof' ? 0.075 : 0.05) * tall;
  const hindZ = fourLegs ? -long * 0.42 : -long * 0.12;
  const thighY = tall - deep * 0.42;
  const elbowY = tall - deep * 0.92;
  for (const side of SIDES) {
    const sign = signOf(side);
    at.set(`${side}Ear`, onHead([0.13 * sign, 0.13, 0.05]));
    const x = half * 0.62 * sign;
    at.set(`${side}Thigh`, [x * 0.92, thighY, hindZ]);
    at.set(`${side}Shin`, [x * 1.04, lerp(hock, thighY, 0.52), hindZ + tall * 0.15]);
    at.set(`${side}Hock`, [x, hock, hindZ - tall * 0.09 * (hock / tall > 0.16 ? 1 : 0.4)]);
    at.set(`${side}HindPaw`, [x, pawY, hindZ - tall * 0.035]);
    if (fourLegs) {
      at.set(`${side}Scapula`, [x * 0.6, tall - deep * 0.1, long * 0.34]);
      at.set(`${side}UpperArm`, [x * 0.95, tall - deep * 0.66, long * 0.45]);
      at.set(`${side}ForeArm`, [x, elbowY, long * 0.45 - tall * 0.1]);
      const carpus = Math.max(pawY * 1.35, hock * 0.86);
      at.set(`${side}Carpus`, [x, carpus, long * 0.45 - tall * 0.075]);
      at.set(`${side}FrontPaw`, [x, pawY, long * 0.45 - tall * 0.06]);
    }
  }
  const tailRise = rad(body.tailRise);
  const tailRoot: Vec3 = [0, tall - deep * 0.2, -long * 0.42 - deep * 0.32];
  const tailWay: Vec3 = [0, Math.sin(tailRise), -Math.cos(tailRise)];
  const joint = (body.tail * tall) / TAIL_BONES.length;
  TAIL_BONES.forEach((name, i) => at.set(name, along(tailRoot, tailWay, joint * i)));

  const tips = {} as Record<Side, [Vec3, Vec3, Vec3]>;
  const span = body.wings * tall;
  for (const side of SIDES) {
    const sign = signOf(side);
    const shoulder: Vec3 = [half * 0.62 * sign, tall - deep * 0.12, long * 0.3];
    const step = (from: Vec3, x: number, y: number, z: number): Vec3 => add(from, [x * span * sign, y * span, z * span]);
    const elbow = step(shoulder, 0.26, 0.08, -0.12);
    const wrist = step(elbow, 0.34, 0.02, 0.17);
    tips[side] = [step(wrist, 0.62, -0.03, -0.26), step(wrist, 0.42, -0.04, -0.62), step(wrist, 0.1, -0.05, -0.68)];
    if (!winged) continue;
    at.set(`${side}WingArm`, shoulder);
    at.set(`${side}WingForeArm`, elbow);
    at.set(`${side}WingHand`, wrist);
    tips[side].forEach((tip, i) => {
      at.set(`${side}Wing${i + 1}a`, wrist);
      at.set(`${side}Wing${i + 1}b`, along(wrist, sub(tip, wrist), 0.48));
    });
  }
  const point = (bone: string): Vec3 => at.get(bone) as Vec3;
  return {
    rig, joints: rig.names.map(point), at: point, tall, deep, long, half, headLength, onHead, headTurn, tips, fourLegs,
    tailTip: along(tailRoot, tailWay, joint * TAIL_BONES.length),
    legLength: length(sub(point('LeftHindPaw'), point('LeftThigh')))
  };
}
