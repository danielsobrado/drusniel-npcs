import skin from '../../config/skin.generated.json';
import type { Vec3 } from '../vec';

const channel = (of: (variance: number) => number): Vec3 =>
  [1, 2, 3].map((c) => skin.profile.reduce((sum, row) => sum + row[c]! * of(row[0]!), 0)) as unknown as Vec3;

/** How far light of each colour spreads in skin, in metres. */
export const SPREAD = channel((variance) => variance).map((variance) => Math.sqrt(variance) / 1000) as unknown as Vec3;

/** How much of a relief as fine as pores is left in each colour of the light that comes out. */
export const RELIEF = channel((variance) => Math.exp((-2 * Math.PI ** 2 * variance) / skin.pore ** 2));

/** Light on a ball of skin: a cosine blurred by `soft`, the spread over the radius. 0 is hard paint. */
export const scattered = (cosine: number, soft: number): number => (cosine + Math.sqrt(cosine ** 2 + (0.8 * soft) ** 2)) / 2;
