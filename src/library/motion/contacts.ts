import art from '../../config/appearance.generated.json';
import { signOf, type Frame, type Side } from '../rig/Frame';
import { clamp, smooth, type Vec3 } from '../vec';
import { BALL, HEEL, WALK, RUN } from './gait';
import { both, type Stance } from './Stance';
import type { NpcClip } from './clips';

export type GroundSampler = (x: number, z: number) => { height: number; normal: Vec3 } | null;
export interface Footing {
  readonly origin: Vec3;
  readonly yaw: number;
  readonly sample: GroundSampler;
  readonly contacts?: FootContacts;
}

interface Pin { toe: boolean; x: number; z: number; phase: number; clip: NpcClip }

/** Per-actor contact history. Leave it out for deterministic random access. */
export class FootContacts {
  private readonly pins = new Map<Side, Pin>();
  public reset(): void { this.pins.clear(); }
  public pin(side: Side, current: Pin, planted: boolean): Pin {
    const old = this.pins.get(side);
    if (!planted) this.pins.delete(side);
    else if (!old || old.toe !== current.toe || old.clip !== current.clip || current.phase < old.phase || current.phase-old.phase > 0.25 ||
      Math.hypot(current.x-old.x,current.z-old.z) > art.motion.stepLimit) this.pins.set(side, current);
    else old.phase = current.phase;
    return this.pins.get(side) ?? current;
  }
}

export function grounded(stance: Stance, frame: Frame, clip: NpcClip, phase: number, ground: Footing): Stance {
  const { origin, yaw, sample, contacts } = ground;
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const length = frame.legLength;
  const limit = clip === 'walk' ? WALK.stance : clip === 'run' ? RUN.stance : 1;
  let pelvis = Infinity;
  const feet = both(side => {
    const foot = stance.feet[side];
    const sign = signOf(side);
    const cycle = phase + (side === 'Left' ? 0 : 0.5);
    const t = cycle - Math.floor(cycle);
    const plant = t < limit;
    const weight = limit === 1 ? 1 : smooth(0,0.06,t)*smooth(limit,limit-0.09,t);
    const pivot = foot.pitch > 0 ? BALL : HEEL;
    const offset = pivot.z*length;
    const forward = offset*Math.cos(foot.pitch) + pivot.y*length*Math.sin(foot.pitch);
    const x = sign*(frame.hipX + foot.at[0]*length + forward*Math.sin(foot.out));
    const z = foot.at[2]*length + forward*Math.cos(foot.out);
    const now = { toe: pivot === BALL, x: origin[0]+x*c+z*s, z: origin[2]+z*c-x*s, phase: t, clip };
    const pin = contacts?.pin(side,now,plant) ?? now;
    const hit = sample(pin.x,pin.z);
    if (!hit || !Number.isFinite(hit.height) || !hit.normal.every(Number.isFinite) || hit.normal[1] < 0.5 || Math.abs(hit.height-origin[1]) > art.motion.stepLimit) {
      contacts?.pin(side,now,false);
      return foot;
    }
    const dx = (pin.x-now.x)*weight/length, dz = (pin.z-now.z)*weight/length;
    const [nx,ny,nz] = hit.normal;
    const pitch = Math.atan2(nx*s+nz*c,ny)*weight;
    const roll = -Math.atan2(nx*c-nz*s,ny)*weight;
    const rise = (hit.height-origin[1] + offset*pitch - forward*Math.sin(foot.out)*sign*roll)/length;
    if (plant) pelvis = Math.min(pelvis,rise);
    const at: Vec3 = [foot.at[0]+sign*(dx*c-dz*s), foot.at[1]+rise, foot.at[2]+dz*c+dx*s];
    return { ...foot, at, pitch: foot.pitch + pitch, roll };
  });
  return { ...stance, feet, hip: [stance.hip[0],stance.hip[1]+(Number.isFinite(pelvis) ? clamp(pelvis,-0.25,0.25) : 0),stance.hip[2]] };
}
