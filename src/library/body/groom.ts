import { groom as detail } from '../../config/realism.generated.json';
import { groom } from '../../config/portrait.generated.json';
import { along, lerp, normalize, smooth, type Vec3 } from '../vec';
import type { Figure } from './Figure';
import { scalpMask } from './hairline';

/** Tapered ridges share the underlying colour and have a shaded root. */
function tuft({ draft, head, dna }: Figure, root: Vec3, drift: Vec3, width: number, lift: number, bone = 'Head'): void {
  const realistic = dna.appearance?.revision === 4;
  const variation = realistic ? detail.variation*Math.sin(root[0]*97+root[1]*41+dna.seed*5) : 0;
  width *= 1+variation;
  const sideways = normalize([-drift[1],drift[0],0]);
  const normal = head.normal(root);
  draft.grid({ zone: 'hair', cols: 2, rows: 3 }, (u,v) => {
    const s = 1-u*2;
    const curve = Math.sin(v*Math.PI);
    const reach = lift*(0.6*curve + v*0.5 - 0.1) - Math.abs(s)*width*0.36*(1-v);
    const p = along(along(along(root,drift,v),sideways,s*width*(1-v*0.97)*(realistic ? 1-detail.taper*curve : 1)+variation*width*curve),normal,reach);
    return { p: head.world(p), w: [[bone,1]], shade: 0.55+variation*curve+0.38*smooth(0,0.65,v) };
  });
}

export function hairlineLocks(figure: Figure, brow: number, deep: number): void {
  const { head } = figure;
  const random = figure.random('hairline');
  const part = random.between(-groom.part,groom.part);
  for (const [fine,count] of [[false,groom.clumps],[true,groom.wisps]] as const) {
    const total=figure.dna.appearance?.dialogue?Math.ceil(count*1.4):count;
    for (let i=0; i<total; i++) {
      const turn = lerp(-1.18,1.18,(i<count?(i+random.next())/count:(i-count+random.next())/(total-count)));
      const point = (rise: number) => head.cast(normalize([Math.sin(turn),rise,Math.cos(turn)]));
      let low = -0.3, high = 2;
      for (let j=0; j<7; j++) {
        const rise = (low+high)/2;
        if (scalpMask(point(rise),brow) < 0.5) low = rise;
        else high = rise;
      }
      const root = point(high);
      const side = Math.sign(turn-part);
      const length = Math.min(0.13,deep*3)*random.between(0.58,1.12);
      const flow = length * side * Math.cos(turn);
      const up = length * (fine ? random.between(-0.65,0.3) : 0.66);
      tuft(figure,root,[flow,up,-length*Math.abs(Math.sin(turn))],fine ? 0.004 : 0.026,deep*1.35);
    }
  }
}

export function browLine(figure: Figure, v: number): number {
  const { brow } = figure.head.form!.anatomy;
  // Sit lower along the brow ridge with a natural arch peaking around 60% across.
  // On a thick shelf of bone they lie flat.
  const arch = Math.sin(Math.pow(v, 0.82) * Math.PI) * 0.017 * (1 - 0.8 * smooth(0.04, 0.056, brow.thick));
  return brow.y - 0.011 - brow.drop*(1-v) + arch - v*v*0.022;
}

export function browLocks(figure: Figure, sign: number, thick: number): void {
  const { head } = figure;
  const random = figure.random('brow.'+sign);
  for (let i=0; i<groom.browLocks; i++) {
    const v = (i+random.next())/groom.browLocks;
    const x = head.marks.eyeX * lerp(0.42,1.55,v)*sign;
    const p = head.before(x,browLine(figure,v)+random.around(0,thick*0.55));
    tuft(figure,p,[0.033*sign,0.023-0.037*v,-0.028*v],0.005,thick*1.1);
  }
}

export function beardLocks(figure: Figure, thick: number, narrow: boolean): void {
  const { head } = figure;
  const random = figure.random('chin');
  const half = narrow ? 0.085 : head.form!.anatomy.jaw.corner[0]*0.79;
  for (let i=0; i<groom.beardLocks; i++) {
    const x = half * (2*(i+random.next())/groom.beardLocks-1);
    const y = head.marks.mouthY - 0.082 + random.around(0,0.024);
    const root = head.before(x,y);
    tuft(figure,root,[x*0.16,-random.between(1.7,2.7)*thick,thick*0.36],0.023,thick*1.42,'Jaw');
  }
}
