import { followThrough } from './secondary';
import art from '../../config/appearance.generated.json';
import type { NpcDna } from '../NpcDna';
import { clamp, smooth } from '../vec';
import { both, type Stance } from './Stance';
import type { NpcClip } from './clips';

export function strike(phase: number): number {
  const { anticipation, impact, rebound } = art.motion;
  const p = phase-Math.floor(phase);
  if (p < anticipation) return smooth(0,anticipation,p);
  if (p < impact) return 1-((p-anticipation)/(impact-anticipation))**2;
  if (p < rebound) return 0.15*Math.sin(Math.PI*(p-impact)/(rebound-impact));
  return 0.055*Math.sin(Math.PI*(p-rebound)/(1-rebound));
}

export function bearingOf(base: Stance, dna: NpcDna, clip: NpcClip, phase: number): Stance {
  const style = dna.appearance;
  if (!style) return base;
  const swing = Math.sin((phase + dna.seed)*Math.PI*2);
  const load = (dna.wear.left === 'shield' ? 1 : 0) - (dna.wear.right === 'hammer' ? 0.6 : 0);
  const quiet = clip === 'idle' || clip === 'guard' || clip === 'talk';
  const bias = quiet ? (style.bias+0.38*swing)*art.motion.sway : 0;
  const effort = clip === 'hammer' ? strike(phase) : 0;
  const recovery = clip === 'hammer' ? 0.025*smooth(art.motion.rebound,0.77,phase)*smooth(1,0.77,phase) : 0;
  const lean = (dna.wear.back === 'backpack' ? 0.052 : 0) - recovery;
  return { ...base,
    hip: [quiet ? clamp(base.hip[0]+bias-load*0.009,-0.085,0.085) : base.hip[0]-load*0.009,base.hip[1]-Math.abs(bias)*0.15,base.hip[2]],
    hipTurn: [base.hipTurn[0],base.hipTurn[1],base.hipTurn[2]-bias*0.6],
    chest: [base.chest[0]+lean,base.chest[1],base.chest[2]+bias+load*0.032],
    head: [base.head[0]+0.024*style.age+style.carriage,base.head[1],base.head[2]-0.45*bias],
    arms: both(side => {
      const arm = base.arms[side];
      const right = side === 'Right';
      const tool = right ? dna.wear.right : dna.wear.left;
      const curl = tool === 'none' ? arm.curl : clamp((tool === 'book' ? 0.58 : 0.94) + (dna.body.hands-1)*0.09);
      const rest = quiet && tool === 'none' ? style.elbow : 0;
      const swing = tool === 'basket' || tool === 'lantern'
        ? art.motion.toolSwing * followThrough(clip,phase,art.motion.toolDamping) : 0;
      return { ...arm, swing, reach:[arm.reach[0],arm.reach[1]+Math.abs(rest)*0.3,arm.reach[2]+rest], curl, pole: [arm.pole[0]+bias,arm.pole[1],arm.pole[2]],
        strike: right && clip === 'hammer' && tool === 'hammer' ? 1-smooth(0,0.52,effort) : 0 };
    })
  };
}
