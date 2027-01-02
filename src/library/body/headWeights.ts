import { smooth, type Vec3 } from '../vec';
import type { Figure } from './Figure';
import type { Weights } from './MeshDraft';

/** The jaw takes the chin and the lower lip along when it opens. */
export function headWeights(figure: Figure, p: Vec3): Weights {
  const { mouthY } = figure.head.marks;
  const jaw = smooth(mouthY + 0.004, mouthY - 0.012, p[1]) * smooth(-0.02, 0.14, p[2]) * smooth(0.3, 0.12, Math.abs(p[0]));
  const throat = smooth(-0.4, -0.52, p[1]) * smooth(0.2, 0, p[2]);
  return [['Head', (1 - jaw) * (1 - throat * 0.6)], ['Jaw', jaw * (1 - throat)], ['Neck', throat * 0.6]];
}
