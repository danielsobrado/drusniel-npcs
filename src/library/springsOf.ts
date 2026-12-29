import { isCreature, skeletonOf, type BeingDna } from './Being';
import { buildCreatureFrame } from './creatures/CreatureFrame';
import { TAIL_BONES } from './creatures/creatureRig';
import { SpringChain } from './motion/springs';
import { along, sub } from './vec';

/** What of a body hangs and swings: a cloak, a tail. Nothing, for most people. */
export function springsOf(dna: BeingDna): SpringChain[] {
  const { rig, joints } = skeletonOf(dna);
  if (isCreature(dna)) return [new SpringChain(rig, joints, TAIL_BONES, buildCreatureFrame(dna).tailTip, { stiffness: 9, drag: 5, limit: 0.7 })];
  if (dna.wear.back !== 'cape') return [];
  const [second, third] = [joints[rig.index('Cape2')]!, joints[rig.index('Cape3')]!];
  const frequency=3.2, omega=2*Math.PI*frequency;
  const response=dna.appearance?.revision===4 ? {frequency,stiffness:omega*omega,drag:2*.78*omega,limit:Math.PI/10} : { stiffness: 5, drag: 4, limit: 0.42 };
  return [new SpringChain(rig, joints, ['Cape1', 'Cape2', 'Cape3'], along(third, sub(third, second), 0.9), response)];
}
