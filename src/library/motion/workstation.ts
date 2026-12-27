import art from '../../config/appearance.generated.json';
import type { NpcDna } from '../NpcDna';
import { buildFrame } from '../rig/Frame';
import { boneIndex } from '../rig/bones';
import { HAMMER, heldSpace, toolScale } from '../rig/hold';
import { add, along, normalize, rotate, scale, sub, type Vec3 } from '../vec';
import { NpcMotion } from './NpcMotion';
import { placeBones } from './skin';

/** Strike face centre in actor coordinates. Used to place the working surface. */
export function hammerContact(dna: NpcDna, phase = art.motion.impact): Vec3 {
  const frame = buildFrame(dna.body);
  const local = along(HAMMER.centre,normalize(HAMMER.axis),HAMMER.reach);
  const point = heldSpace(frame,'Right').at(scale(local,toolScale(frame,dna.body.hands)));
  const hand = boneIndex('RightHand');
  const pose = new NpcMotion(dna).at({ clip:'hammer', time:0, phase });
  const joint = placeBones(frame.joints,pose)[hand]!;
  return add(joint.at,rotate(joint.turn,sub(point,frame.joints[hand]!)));
}
