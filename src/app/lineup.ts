import { RACES, RACE_IDS, normalizeNpcRecipe, type NpcLevel, type NpcRecipe } from '../library/index';
import type { Project } from './Project';

export interface Place {
  readonly recipe: NpcRecipe;
  readonly level: NpcLevel;
  readonly label: string;
}

const LEVELS: readonly NpcLevel[] = ['near', 'middle', 'far'];

/** Who stands beside whom: the person of the project, changed in one respect only. */
export function lineupOf({ recipe, lineup: { kind, count } }: Project): Place[] {
  const [adult, old] = RACES[recipe.race].years;
  const with_ = (change: Partial<NpcRecipe>, label: string, level: NpcLevel = 'near'): Place => ({ recipe: normalizeNpcRecipe({ ...recipe, ...change }), level, label });
  const steps = Array.from({ length: count }, (_, i) => i / Math.max(1, count - 1));
  switch (kind) {
    case 'people': return steps.map((_, i) => with_({ seedSalt: recipe.seedSalt + i }, `Variation ${recipe.seedSalt + i}`));
    case 'races': return RACE_IDS.map((race) => {
      const [young, aged] = RACES[race].years;
      return with_({ race, ageYears: Math.round(young + ((recipe.ageYears - adult) / (old - adult)) * (aged - young)) }, RACES[race].label);
    });
    case 'ages': return steps.map((share) => {
      const ageYears = Math.round(adult + (old * 1.15 - adult) * share);
      return with_({ ageYears }, `${ageYears} years`);
    });
    case 'wealth': return steps.map((wealth) => with_({ context: { ...recipe.context, wealth } }, `Wealth ${Math.round(wealth * 100)} %`));
    case 'levels': return LEVELS.map((level) => with_({}, level, level));
  }
}
