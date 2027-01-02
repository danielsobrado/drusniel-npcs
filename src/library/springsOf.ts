import { isCreature, skeletonOf, type BeingDna } from './Being';
import { buildCreatureFrame } from './creatures/CreatureFrame';
import { TAIL_BONES } from './creatures/creatureRig';
import { SpringChain } from './motion/springs';
import { along, sub } from './vec';

/** What of a body hangs and swings: a cloak, a tail, or a long flowing robe/dress skirt. */
export function springsOf(dna: BeingDna): SpringChain[] {
  const { rig, joints } = skeletonOf(dna);
  if (isCreature(dna)) return [new SpringChain(rig, joints, TAIL_BONES, buildCreatureFrame(dna).tailTip, { stiffness: 9, drag: 5, limit: 0.7 })];
  const chains: SpringChain[] = [];
  if (dna.wear.back === 'cape') {
    const [second, third] = [joints[rig.index('Cape2')]!, joints[rig.index('Cape3')]!];
    const frequency = 3.2, omega = 2 * Math.PI * frequency;
    const response = dna.appearance?.revision === 4 ? { frequency, stiffness: omega * omega, drag: 2 * 0.78 * omega, limit: Math.PI / 10 } : { stiffness: 5, drag: 4, limit: 0.42 };
    chains.push(new SpringChain(rig, joints, ['Cape1', 'Cape2', 'Cape3'], along(third, sub(third, second), 0.9), response));
  }
  if (!dna.body.form && (dna.wear.top === 'robe' || dna.wear.top === 'dress')) {
    const skirtResponse = { frequency: 2.6, stiffness: 28, drag: 9, limit: 0.24 };
    const front = joints[rig.index('SkirtFront')]!;
    const back = joints[rig.index('SkirtBack')]!;
    chains.push(new SpringChain(rig, joints, ['SkirtFront'], along(front, [0, -1, 0.08], 0.42), skirtResponse));
    chains.push(new SpringChain(rig, joints, ['SkirtBack'], along(back, [0, -1, -0.08], 0.42), skirtResponse));
  }
  return chains;
}
