import type { Frame } from '../rig/Frame';
import { boneIndex } from '../rig/bones';
import { AXE, FORK_TIP, HAMMER, heldSpace, toolScale } from '../rig/hold';
import { add, along, normalize, rotate, scale, sub, type Vec3 } from '../vec';
import { placeBones } from './skin';
import type { NpcPose } from './solve';

export function workingPoint(frame: Frame, hands: number, clip: 'dig'|'chop'|'hammer', pose: NpcPose): Vec3 {
  const tool = clip === 'chop' ? AXE : HAMMER;
  const local = clip === 'dig' ? FORK_TIP : along(tool.centre,normalize(tool.axis),tool.reach);
  const point = heldSpace(frame,'Right').at(scale(local,toolScale(frame,hands)));
  const hand = boneIndex('RightHand');
  const joint = placeBones(frame.joints,pose,frame.rig)[hand]!;
  return add(joint.at,rotate(joint.turn,sub(point,frame.joints[hand]!)));
}
