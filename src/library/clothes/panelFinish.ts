import { cloth } from '../../config/realism.generated.json';
import type { Figure } from '../body/Figure';
import { smooth } from '../vec';
import type { Cut } from './Cover';
import { panelOf } from './envelope';

const tau = 2 * Math.PI;
export function panelFinish(figure: Figure, cut: Cut) {
  const { depth, period, hem } = panelOf(figure, cut);
  const phase = tau * figure.random('panel.' + cut.zone + '.0').next();
  const radius = 0.16 * figure.frame.wide;
  const waves = Math.max(1, Math.round((tau * radius) / period));
  const bottom = figure.frame.hipY - cut.hem * figure.frame.legLength;
  const top = figure.torso.y(cut.top);
  return (y: number, angle: number) => {
    const edge = Math.max(0, Math.min(top - y, y - bottom));
    const seam = cloth.seam * Math.exp(-(((edge - hem) / 0.003) ** 2));
    if (figure.far || !depth) return 0;
    const vertical = (tau * (top - y)) / period;
    const ridges =
      0.65 * Math.sin(waves * angle + phase + 0.6 * Math.sin(vertical / 3)) +
      0.35 * Math.sin(Math.round(waves / 0.61) * angle - phase);
    return seam + Math.min(depth, cloth.fold) * ridges * smooth(0, 0.012, edge);
  };
}
