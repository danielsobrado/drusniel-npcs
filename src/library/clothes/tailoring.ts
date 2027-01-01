import art from '../../config/appearance.generated.json';
import type { Figure } from '../body/Figure';
import { clamp, smooth } from '../vec';
import type { Cover, Cut } from './Cover';

/** Leg lengths below the hip at which clothes end over a body without legs. */
const UNLEGGED = 0.1;

export function tailored(figure: Figure, cut: Cut): Cut {
  return figure.dna.body.form ? { ...fitted(figure, cut), hem: Math.min(cut.hem, UNLEGGED) } : fitted(figure, cut);
}

function fitted(figure: Figure, cut: Cut): Cut {
  const style = figure.dna.appearance;
  if (!style) return cut;
  const [hem = 0, flare = 0, collar = 0] = art.cuts[style.culture];
  const cold = style.climate === 'cold' ? 1 : style.climate === 'hot' ? -1 : 0;
  const layer = (cold + 1) * 0.0025;
  return { ...cut, hem: clamp(cut.hem + (hem + cold*0.018) / figure.frame.legLength,0.07,0.95),
    ease: cut.ease + layer, flare: cut.flare + flare, top: Math.min(1.015,cut.top + collar*0.55), drop: Math.max(0.01,cut.drop - collar*0.3) };
}

const ridge = (x: number) => Math.exp(-x*x);
const path = (d: number) => ridge(d) - 0.5*(ridge(d-1.5) + ridge(d+1.5));

/** Folds radiate from a fixed set of anchors shared across all three levels. */
export function foldField(figure: Figure, cut: Cut, belted: boolean) {
  const random = figure.random('drape.' + cut.zone);
  const { folds, ridgeWidth } = art.cloth;
  const { frame, torso } = figure;
  const waist = torso.y(belted ? 0.24 : 0.47);
  const hem = frame.hipY - cut.hem * frame.legLength;
  const guides = Array.from({ length: folds }, (_, i) => ({
    angle: ((i+random.between(-0.25,0.25)) / folds)*2*Math.PI,
    drift: random.between(-0.26,0.26), width: ridgeWidth * random.between(0.8,1.8),
    depth: cut.folds * random.between(0.55,1.4)
  }));
  return (y: number, angle: number): number => {
    const t = clamp((waist-y)/Math.max(0.01,waist-hem));
    let amplitude = 0;
    for (const guide of guides) {
      const offset = angle - guide.angle - t*guide.drift;
      const distance = (offset - Math.round(offset/(2*Math.PI))*2*Math.PI)*0.16;
      if (Math.abs(distance) < 5*guide.width) amplitude += path(distance/guide.width)*guide.depth;
    }
    const stretch = Math.sin(Math.PI * t * 0.78);
    const hanging = amplitude * stretch;
    const crease = figure.far ? 0 : cut.folds * 0.68 * path((y-waist-0.045+0.026*Math.cos(angle*2+figure.dna.seed))/ridgeWidth);
    return Math.max(-cut.ease * 0.48,hanging + crease) * frame.wide;
  };
}

export function mend(figure: Figure, cover: Cover, lift: number, height: number): void {
  const { draft, dna, frame } = figure;
  const style = dna.appearance;
  if (!style || figure.far || style.repair < style.finish - 0.7) return;
  const size = art.cloth.patchWidth * frame.wide;
  const centre = 0.33 * Math.sign(style.bias || 1);
  draft.role = 'repair';
  draft.grid({ zone: 'second', cols: figure.count(10,4), rows: figure.count(8,3) }, (u,v) => {
    const angle = centre + (u-0.5)*0.43 + (v-0.5)*0.062;
    const y = height + (v-0.5)*size*0.83 + (u-0.5)*size*style.bias*0.19;
    const border = Math.min(u,v,1-u,1-v);
    const p = cover.onSurface(y,angle,(lift+0.003+0.001*smooth(0.12,0,border))*frame.wide);
    return { p, w: cover.weights(y,angle), shade: 0.84, edge: border < 0.11 ? 1 : 0 };
  });
  draft.role = 'garment';
}
