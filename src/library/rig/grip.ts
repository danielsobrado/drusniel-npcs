import art from '../../config/appearance.generated.json';
import type { NpcDna } from '../NpcDna';
import { along, clamp, dot, length, normalize, scale, sub, type Vec3 } from '../vec';
import { ARM_AXIS, PALM_AXIS, jointOf, type Frame, type Side } from './Frame';
import { HAMMER, gripPoint, heldSpace, toolScale } from './hold';

export type Grip = readonly (readonly [number, number])[];
const { pole, shield, pad, samples } = art.grip;
const radii: Readonly<Record<string,number>> = {
  hammer: HAMMER.radius, axe: pole, pick: art.grip.pick, shield, spear: pole*0.92, fork: pole, crook: pole, cane: pole, staff: pole
};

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
  const shaft = normalize(heldSpace(frame,side).way(['hammer','pick','axe'].includes(tool) ? HAMMER.shaft : [0,1,0]));
  const project = (v: Vec3) => along(v,shaft,-dot(v,shaft));
  const forward = project(ARM_AXIS[side]), inward = project(PALM_AXIS[side]);
  const thickness = (1-0.12*dna.body.feminine)*(dna.wear.hands === 'gloves' ? 1.12 : 1);
  const shaftRadius = radius*toolScale(frame,dna.body.hands)/frame.handLength;
  const move = (p: Vec3, a: number, l: number) => along(along(p,forward,l*Math.cos(a)),inward,l*Math.sin(a));
  return ['Index','Middle','Ring','Pinky'].map(name => {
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
    return bends;
  });
}
