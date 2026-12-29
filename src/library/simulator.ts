import { CULTURE_IDS, PROFESSIONS, PROFESSION_IDS, RACES, RACE_IDS, type CultureId, type RaceId } from './catalog';
import type { NpcRecipeInput } from './NpcRecipe';
import { seedStream } from './random';

/** What the World Simulator says of a resident, as far as it is seen on them. */
export interface SimulatorResident {
  readonly revision?: 1 | 2 | 3 | 4;
  readonly id: string | number;
  readonly sex?: string | null;
  readonly age?: number | null;
  readonly role?: string | null;
  readonly profession?: string | null;
  /** How weighty they are in their town: basic, standard or major. */
  readonly tier?: string | null;
  readonly identity?: { readonly ancestryId?: string | null } | null;
}

const MEANS: Readonly<Record<string, number>> = { basic: 0.15, standard: 0.5, major: 0.9 };
/** Years of a human's life; other races are as old for their kind. */
const HUMAN_YEARS = RACES.human.years;

function tradeOf({ id, role, profession }: SimulatorResident, culture: CultureId): string {
  const names = [profession, role].filter((name): name is string => typeof name === 'string');
  for (const name of names) {
    const fitting = PROFESSION_IDS.filter((trade) => {
      const row = PROFESSIONS[trade]!;
      return (row.culture === undefined || row.culture === culture) && row.simulator?.includes(name);
    });
    // A realm's own dress goes before what is worn everywhere.
    const own = fitting.filter((trade) => PROFESSIONS[trade]!.culture === culture);
    if (fitting.length > 0) return seedStream(String(id), 'trade').pick(own.length > 0 ? own : fitting);
  }
  return 'neighbour';
}

/** A recipe for somebody the World Simulator knows. Null for peoples this library has no body for. */
export function recipeOfResident(resident: SimulatorResident, culture: CultureId): NpcRecipeInput | null {
  const race = (resident.identity?.ancestryId ?? 'human') as RaceId;
  if (!RACE_IDS.includes(race)) return null;
  if (!CULTURE_IDS.includes(culture)) throw new Error(`Unknown culture: ${culture}.`);
  const profession = tradeOf(resident, culture);
  const trade = PROFESSIONS[profession]!;
  const [adult, old] = RACES[race].years;
  const [young, aged] = HUMAN_YEARS;
  const years = typeof resident.age === 'number' ? Math.max(adult, race === 'human' ? resident.age : adult + ((resident.age - young) / (aged - young)) * (old - adult)) : undefined;
  return {
    revision: resident.revision ?? 1,
    npcId: String(resident.id), race,
    sexPresentation: resident.sex === 'female' || resident.sex === 'f' ? 1 : resident.sex ? 0 : undefined,
    ageYears: years === undefined ? undefined : Math.round(years),
    context: {
      profession, culture,
      wealth: resident.tier && resident.tier in MEANS ? trade.wealth * 0.6 + MEANS[resident.tier]! * 0.4 : undefined
    }
  };
}
