import { panels } from '../../config/realism.generated.json';
import type { Figure } from '../body/Figure';
import type { Cut } from './Cover';

export function panelOf({ dna }: Figure, cut: Cut) {
  const top = dna.wear.top;
  const material =
    top === 'plate' || top === 'mail'
      ? top
      : cut.zone === 'leather'
        ? 'leather'
        : top === 'robe' || dna.appearance?.climate === 'cold'
          ? 'wool'
          : 'linen';
  const [thick, gap, depth, period, hem, wear] = panels[material] as [number, number, number, number, number, number];
  return { clearance: (gap + thick * 0.5) / 1000, depth: depth / 1000, period: period / 1000, hem: hem / 1000, wear };
}
