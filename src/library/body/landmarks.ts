import type { NpcDna } from '../NpcDna';
import { buildFrame, SIDES, signOf, type Frame } from '../rig/Frame';
import { boneIndex } from '../rig/bones';
import type { Vec3 } from '../vec';
import { formOf } from '../face/identity';
import { HINGE } from '../face/moves';
import { HeadShape } from './HeadShape';

export function globe(head: HeadShape, sign: number): Vec3 {
  if (head.form) { const [x,y,z] = head.form.globe; return [x * sign,y,z]; }
  const { eyeX, eyeY, eyeRadius } = head.marks;
  const x = eyeX * sign;
  return [x, eyeY, head.before(x, eyeY)[2] - eyeRadius * 0.76];
}

export function resolveHeadLandmarks(dna: NpcDna): { frame: Frame; head: HeadShape } {
  const base = buildFrame(dna.body);
  const head = new HeadShape(base, dna.face, dna.appearance, formOf(dna));
  const joints = [...base.joints];
  if (head.form) joints[boneIndex('Jaw')] = head.world([0, ...HINGE]);
  for (const side of SIDES) {
    const centre = head.world(globe(head, signOf(side)));
    joints[boneIndex(side + 'Eye')] = centre;
    joints[boneIndex(side + 'Lid')] = centre;
  }
  return { frame: { ...base, joints }, head };
}
