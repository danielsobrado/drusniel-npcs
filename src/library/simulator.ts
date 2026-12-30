import { CULTURE_IDS, PROFESSIONS, PROFESSION_IDS, RACES, RACE_IDS, type CultureId, type NpcWear, type RaceId } from './catalog';
import type { NpcRecipeInput, NpcRevision } from './NpcRecipe';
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

/** What the host has settled about a resident already. */
export interface ResidentOptions {
  /** The trade they are cast in: a row of the wardrobe. Without it one is picked that fits what the simulator says. */
  readonly profession?: string | undefined;
  /** Goes before the resident's own. */
  readonly revision?: NpcRevision | undefined;
  /** Held in the right hand, with nothing in the left. `normalizeNpcRecipe` refuses one it does not know. */
  readonly tool?: string | undefined;
  /** Leave out age and wealth, which shape a body, so that a town can dress many people in few bodies. */
  readonly shared?: boolean | undefined;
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
export function recipeOfResident(resident: SimulatorResident, culture: CultureId, options: ResidentOptions = {}): NpcRecipeInput | null {
  const race = (resident.identity?.ancestryId ?? 'human') as RaceId;
  if (!RACE_IDS.includes(race)) return null;
  if (!CULTURE_IDS.includes(culture)) throw new Error(`Unknown culture: ${culture}.`);
  const profession = options.profession ?? tradeOf(resident, culture);
  if (!Object.hasOwn(PROFESSIONS, profession)) throw new Error(`Unknown profession: ${profession}.`);
  const trade = PROFESSIONS[profession]!;
  const known = {
    revision: options.revision ?? resident.revision ?? 1,
    npcId: String(resident.id), race,
    sexPresentation: resident.sex === 'female' || resident.sex === 'f' ? 1 : resident.sex ? 0 : undefined,
    ...(options.tool === undefined ? {} : { overrides: { wear: { right: options.tool as NpcWear['right'], left: 'none' as const } } })
  };
  if (options.shared) return { ...known, context: { profession, culture } };
  const [adult, old] = RACES[race].years;
  const [young, aged] = HUMAN_YEARS;
  const years = typeof resident.age === 'number' ? Math.max(adult, race === 'human' ? resident.age : adult + ((resident.age - young) / (aged - young)) * (old - adult)) : undefined;
  return {
    ...known,
    ageYears: years === undefined ? undefined : Math.round(years),
    context: {
      profession, culture,
      wealth: resident.tier && resident.tier in MEANS ? trade.wealth * 0.6 + MEANS[resident.tier]! * 0.4 : undefined
    }
  };
}
