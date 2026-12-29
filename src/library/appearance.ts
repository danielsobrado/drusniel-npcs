import art from '../config/appearance.generated.json';
import type { ClimateId, CultureId, FaceShape } from './catalog';
import type { NpcRecipe } from './NpcRecipe';
import { seedStream } from './random';
import { clamp } from './vec';

export interface Appearance {
  readonly revision: 2 | 3 | 4;
  readonly dialogue?: boolean;
  readonly identity?: string;
  readonly culture: CultureId;
  readonly climate: ClimateId;
  readonly age: number;
  readonly finish: number;
  readonly factors: readonly number[];
  readonly spacing: number;
  readonly bias: number;
  readonly repair: number;
  readonly carriage: number;
  readonly elbow: number;
  readonly cadence: number;
}

export function appearanceOf({ npcId, seedSalt, context, revision }: NpcRecipe, age: number): Appearance {
  const trait = (key: string) => seedStream(npcId, 'appearance.' + key, seedSalt).between(-1, 1);
  const factors = ['length', 'width', 'depth', 'volume'].map(trait);
  return {
    revision: revision === 4 ? 4 : revision === 3 ? 3 : 2,
    ...(revision === 3 || revision === 4 ? { identity: JSON.stringify([npcId, seedSalt]) } : {}),
    culture: context.culture, climate: context.climate, age: clamp(age),
    finish: clamp(context.wealth * 0.65 + 0.2 + trait('maintenance') * 0.24),
    factors, spacing: (0.4 * factors[1]! + 0.6 * trait('spacing')) * art.face.spacing,
    carriage: trait('carriage')*art.motion.carriage, elbow: trait('elbow')*art.motion.restElbow,
    cadence: 1 + trait('cadence')*art.motion.cadence,
    bias: trait('load'), repair: trait('repair')
  };
}

export function sculptFace(face: FaceShape, { factors, age }: Appearance): FaceShape {
  const result = { ...face };
  const rows = art.face.correlations;
  for (const key of Object.keys(rows) as (keyof typeof rows)[]) {
    const shift = rows[key].reduce((sum, weight, i) => sum + weight * factors[i]!, 0);
    result[key] = clamp(face[key] + shift * art.face.spread);
  }
  result.cheeks = clamp(result.cheeks - age * 0.13);
  result.brow = clamp(result.brow + age * 0.09);
  return result;
}
