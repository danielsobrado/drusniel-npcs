import art from '../../config/appearance.generated.json';
import type { NpcDna } from '../NpcDna';
import { add, along, axisAngle, clamp, cross, dot, length, lerp, multiply, normalize, rotate, scale, smooth, sub, type Quat, type Vec3 } from '../vec';
import { ARM_AXIS, PALM_AXIS, signOf, jointOf, type Frame, type Side } from './Frame';
import { HAMMER, gripPoint, heldSpace, holdOf, toolScale } from './hold';

export type Grip = readonly (readonly [number, number])[];
const { pole, shield, pad, samples } = art.grip;
const radii: Readonly<Record<string,number>> = {
  hammer: HAMMER.radius, axe: pole, pick: art.grip.pick, shield, spear: pole*0.92, fork: pole, crook: pole, cane: pole, staff: pole, knife: art.grip.knife,
  basket: art.grip.basket, lantern: art.grip.lantern
};

export const FINGERS = ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'] as const;

/** Turns of both links of every finger against the hand, for a hand that closes: 0 open to 1 a fist, or just round what it grips. */
export function fingerTurns(side: Side, curl: number, grip?: Grip, realistic = false): Record<(typeof FINGERS)[number], readonly [Quat, Quat]> {
  const axis = normalize(cross(ARM_AXIS[side], PALM_AXIS[side]));
  const link = (i: number): readonly [Quat, Quat] => {
    const own = clamp(curl + (realistic ? smooth(.85,.52,curl)*i*.045 : curl < 0.7 ? i * 0.045 : 0));
    const first = axisAngle(axis, grip?.[i]?.[0] ?? own * 1.35);
    return [first, multiply(first, axisAngle(axis, grip?.[i]?.[1] ?? own * 1.7))];
  };
  const across = normalize(add(ARM_AXIS[side], scale(axis, 0.6)));
  const inward = signOf(side) * (grip?.[4]?.[0] ?? lerp(0.1,0.75,curl));
  const thumb = multiply(axisAngle(across, -inward), axisAngle(axis, grip?.[4]?.[1] ?? curl * 0.35));
  return { Thumb: [thumb, multiply(thumb, axisAngle(across, -inward * 0.8))], Index: link(0), Middle: link(1), Ring: link(2), Pinky: link(3) };
}

function gap(start: Vec3, end: Vec3, radius: number): number {
  const d = sub(end,start);
  const nearest = along(start,d,clamp(-dot(start,d)/Math.max(1e-10,dot(d,d))));
  return length(nearest)-radius;
}

/** Fit both finger links in the shaft's perpendicular plane once per rig. */
export function fitGrip(frame: Frame, dna: NpcDna, side: Side): Grip | undefined {
  const tool = side === 'Right' ? dna.wear.right : dna.wear.left;
  const radius = radii[tool];
  if (!radius || !dna.appearance) return;
  const centre = gripPoint(frame,side);
  const shaft = normalize(heldSpace(frame,side,holdOf(tool)).way(holdOf(tool) === 'over' ? [1,0,0] : ['hammer','pick','axe','knife'].includes(tool) ? HAMMER.shaft : [0,1,0]));
  const project = (v: Vec3) => along(v,shaft,-dot(v,shaft));
  const forward = project(ARM_AXIS[side]), inward = project(PALM_AXIS[side]);
  const thickness = (1-0.12*dna.body.feminine)*(dna.wear.hands === 'gloves' ? 1.12 : 1);
  const shaftRadius = radius*toolScale(frame,dna.body.hands)/frame.handLength;
  const move = (p: Vec3, a: number, l: number) => along(along(p,forward,l*Math.cos(a)),inward,l*Math.sin(a));
  const fingers = ['Index','Middle','Ring','Pinky'].map(name => {
    const first = jointOf(frame,side+'Hand'+name+'1');
    const start = project(scale(sub(first,centre),1/frame.handLength));
    const link = length(sub(jointOf(frame,side+'Hand'+name+'2'),first))/frame.handLength;
    const target = shaftRadius + pad*thickness*(name === 'Pinky' ? 0.86 : 1);
    let best = Infinity;
    let bends: [number,number] = [1,1.5];
    for (let i=0; i<=samples; i++) {
      const a = 0.15+1.35*i/samples;
      const mid = move(start,a,link);
      const near = gap(start,mid,target);
      for (let j=0; j<=samples; j++) {
        const b = 0.65+1.4*j/samples;
        const tip = move(mid,a+b,link*0.235/0.23);
        const far = gap(mid,tip,target);
        const loss = 16*Math.min(0,near,far)**2 + near**2 + far**2 + 0.35*(length(tip)-target)**2;
        if (loss < best) { best = loss; bends = [a,b]; }
      }
    }
    if (dna.appearance?.revision===4) {
      const clearance=.001/frame.handLength;
      const fit=(max:number,margin:(a:number)=>number)=>{
        let lo=0,hi=max;
        for(let i=0;i<8;i++){
          const mid=(hi+lo)/2;
          if(margin(mid)<clearance) hi=mid;
          else lo=mid;
        }
        return lo;
      };
      const a=fit(Math.min(bends[0],85*Math.PI/180),v=>gap(start,move(start,v,link),target));
      const mid=move(start,a,link);
      const b=fit(Math.min(bends[1],95*Math.PI/180),v=>gap(mid,move(mid,a+v,link*.235/.23),target));
      bends=[a,b];
    }
    return bends;
  });
  const axis = normalize(cross(ARM_AXIS[side],PALM_AXIS[side]));
  const across = normalize(add(ARM_AXIS[side],scale(axis,0.6)));
  const thumb = jointOf(frame,side+'HandThumb1');
  const next = jointOf(frame,side+'HandThumb2');
  const origin = project(scale(sub(thumb,centre),1/frame.handLength));
  const proximal = scale(sub(next,thumb),1/frame.handLength);
  const distal = add(add(scale(ARM_AXIS[side],0.2),[0,0,0.1]),scale(PALM_AXIS[side],0.03));
  const radiusAtPad = shaftRadius + thickness*0.056;
  let best = Infinity;
  let opposition: [number,number] = [0.7,0.33];
  for (let i=0;i<=samples;i++) for (let j=0;j<=samples;j++) {
    const a=0.25+1.5*i/samples, b=-0.3+1.7*j/samples;
    const turn = -signOf(side)*a;
    const first = multiply(axisAngle(across,turn),axisAngle(axis,b));
    const middle = add(origin,project(rotate(first,proximal)));
    const tip = add(middle,project(rotate(multiply(first,axisAngle(across,turn*0.8)),distal)));
    const penetration = Math.min(0,gap(origin,middle,radiusAtPad),gap(middle,tip,radiusAtPad));
    // A thumb closes over the fingers: it never stands along the shaft.
    const along = dot(add(rotate(first, proximal), rotate(multiply(first,axisAngle(across,turn*0.8)),distal)),shaft);
    const loss = 8*penetration**2 + (length(tip)-radiusAtPad)**2 + 0.6*along**2;
    if (loss < best) { best = loss; opposition = [a,b]; }
  }
  return [...fingers,opposition];
}
