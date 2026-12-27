import type { NpcDna } from '../NpcDna';
import { buildFrame, SIDES, signOf, type Frame } from '../rig/Frame';
import { boneIndex } from '../rig/bones';
import type { Vec3 } from '../vec';
import { HeadShape } from './HeadShape';

export function globe(head: HeadShape, sign: number): Vec3 {
  const { eyeX, eyeY, eyeRadius } = head.marks;
  const x = eyeX * sign;
  return [x, eyeY, head.before(x, eyeY)[2] - eyeRadius * 0.76];
}

export function resolveHeadLandmarks(dna: NpcDna): { frame: Frame; head: HeadShape } {
  const base = buildFrame(dna.body);
  const head = new HeadShape(base, dna.face, dna.appearance);
  const joints = [...base.joints];
  for (const side of SIDES) {
    const centre = head.world(globe(head, signOf(side)));
    joints[boneIndex(side + 'Eye')] = centre;
    joints[boneIndex(side + 'Lid')] = centre;
  }
  return { frame: { ...base, joints }, head };
}
