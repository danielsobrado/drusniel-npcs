import art from '../../config/appearance.generated.json';
import { smooth } from '../vec';
import type { Figure } from './Figure';

/** Project stains onto the front panel before posing, independently of tessellation. */
export function panelWear(figure: Figure) {
  const { dna, frame } = figure;
  const { count, radius, stretch, strength } = art.wear;
  const { finish, bias } = dna.appearance!;
  const random = figure.random('wear.front');
  const work = dna.manner.work;
  const surface = work === 'hammer' ? 1 : work === 'tend' ? 0.7 : 0.32;
  const events = Array.from({length:count}, () => {
    const turn = random.between(-1,1);
    return {
      x:random.between(-0.12,0.12)+bias*0.04, y:random.between(0.35,0.62),
      c:Math.cos(turn), s:Math.sin(turn), size:radius*random.between(0.55,1.3),
      weight:strength*surface*(1-finish*0.85)*random.between(0.45,1)
    };
  });
  return (x: number,y: number,z: number) => {
    const front = smooth(0,0.09,z/frame.wide);
    if (!front || y/frame.height > 0.8 || Math.abs(x/frame.wide) > 0.35) return 0;
    let clean = 1;
    for (const e of events) {
      const dx = (x/frame.wide-e.x)/e.size;
      const dy = (y/frame.height-e.y)/e.size;
      const distance = (dx*e.c+dy*e.s)**2 + ((dy*e.c-dx*e.s)/stretch)**2;
      if (distance < 9) clean *= 1-e.weight*Math.exp(-distance);
    }
    return front*(1-clean);
  };
}
