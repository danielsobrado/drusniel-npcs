import art from '../../config/appearance.generated.json';
import type { NpcDna } from '../NpcDna';
import { buildFrame } from '../rig/Frame';
import type { Vec3 } from '../vec';
import { NpcMotion } from './NpcMotion';
import { workingPoint } from './workingPoint';

/** Strike face centre in actor coordinates. Used to place the working surface. */
export function hammerContact(dna: NpcDna, phase = art.motion.impact): Vec3 {
  return toolContact(dna,'hammer',phase);
}

export function toolContact(dna: NpcDna, clip: 'dig'|'chop'|'hammer', phase = 0.5): Vec3 {
  const pose = new NpcMotion(dna).at({clip,time:0,phase});
  return workingPoint(buildFrame(dna.body),dna.body.hands,clip,pose);
}
