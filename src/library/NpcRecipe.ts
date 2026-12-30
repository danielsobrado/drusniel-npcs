import { CLIMATES, CULTURES, PROFESSIONS, RACES, type ClimateId, type CultureId, type RaceId } from './catalog';
import { mergeDna, type NpcDnaOverrides } from './NpcDna';

export interface NpcContext {
  /** A row of config/wardrobe.yaml. */
  readonly profession: string;
  readonly culture: CultureId;
  /** 0 poor to 1 rich. */
  readonly wealth: number;
  readonly climate: ClimateId;
}

/** Everything that decides somebody. The same recipe always gives the same person. */
export interface NpcRecipe {
  /** Whose person this is, for good: the World Simulator's id. */
  readonly npcId: string;
  readonly revision?: NpcRevision;
  readonly race: RaceId;
  /** 0 man to 1 woman. */
  readonly sexPresentation: number;
  readonly ageYears: number;
  readonly context: NpcContext;
  /** Another person of the same life. */
  readonly seedSalt: number;
  /** What an editor fixed by hand. The rest stays as it was drawn. */
  readonly overrides: NpcDnaOverrides;
}

export interface NpcRecipeInput {
  readonly npcId: string;
  readonly revision?: NpcRevision;
  readonly race?: RaceId | undefined;
  readonly sexPresentation?: number | undefined;
  readonly ageYears?: number | undefined;
  readonly context?: { readonly [Key in keyof NpcContext]?: NpcContext[Key] | undefined } | undefined;
  readonly seedSalt?: number | undefined;
  /** Another name for `seedSalt`. Both given have to agree. */
  readonly seed?: number | undefined;
  readonly overrides?: NpcDnaOverrides | undefined;
}

const DOCUMENT = 'drusniel-npc';
export const NPC_SCHEMA_VERSION = 1;
const MIDDLE_AGE = 0.35;

function row<T extends object>(table: T, id: unknown, what: string): keyof T {
  if (typeof id === 'string' && Object.hasOwn(table, id)) return id as keyof T;
  throw new Error(`Unknown ${what}: ${String(id)}.`);
}

function number(value: unknown, low: number, high: number, what: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`${what} has to be a number.`);
  return Math.min(high, Math.max(low, value));
}

function saltOf({ seed, seedSalt }: NpcRecipeInput): number {
  if (seed !== undefined && seedSalt !== undefined && seed !== seedSalt) throw new Error('seed and seedSalt name the same thing and have to be equal.');
  return Math.round(number(seedSalt ?? seed ?? 0, 0, 0x7fffffff, seedSalt === undefined && seed !== undefined ? 'seed' : 'seedSalt'));
}

/** Checks a recipe and fills in what it leaves out. Throws an Error that names the wrong field. */
export function normalizeNpcRecipe(input: NpcRecipeInput): NpcRecipe {
  if (typeof input.npcId !== 'string' || input.npcId === '') throw new Error('npcId has to be a text that is not empty.');
  if (input.revision !== undefined && input.revision !== 1 && input.revision !== 2 && input.revision !== 3 && input.revision !== 4) throw new Error('Unsupported NPC generator revision.');
  const profession = row(PROFESSIONS, input.context?.profession ?? 'neighbour', 'profession') as string;
  const trade = PROFESSIONS[profession] as (typeof PROFESSIONS)[string];
  const race = row(RACES, input.race ?? trade.race ?? 'human', 'race');
  const culture = row(CULTURES, input.context?.culture ?? trade.culture ?? 'lumeshire', 'culture');
  const [adult, old] = RACES[race].years;
  return {
    npcId: input.npcId,
    revision: input.revision ?? 1,
    race,
    sexPresentation: number(input.sexPresentation ?? trade.sex ?? 0, 0, 1, 'sexPresentation'),
    ageYears: number(input.ageYears ?? Math.round(adult + (old - adult) * (trade.age ?? MIDDLE_AGE)), adult * 0.8, old * 1.4, 'ageYears'),
    context: {
      profession,
      culture,
      wealth: number(input.context?.wealth ?? trade.wealth, 0, 1, 'context.wealth'),
      climate: row(CLIMATES, input.context?.climate ?? trade.climate ?? CULTURES[culture].climate, 'climate')
    },
    seedSalt: saltOf(input),
    overrides: mergeDna({}, input.overrides ?? {})
  };
}

/** A recipe as JSON text, to keep or to send: a few hundred bytes. */
export function serializeNpcRecipe(recipe: NpcRecipe): string {
  return JSON.stringify({ format: DOCUMENT, schemaVersion: NPC_SCHEMA_VERSION, ...recipe });
}

/** Reads what `serializeNpcRecipe` wrote. */
export function parseNpcRecipe(text: string): NpcRecipe {
  const document = JSON.parse(text) as (NpcRecipeInput & { format?: unknown; schemaVersion?: unknown }) | null;
  if (document?.format !== DOCUMENT) throw new Error('This is not a recipe of a person.');
  if (document.schemaVersion !== NPC_SCHEMA_VERSION) throw new Error(`Recipe version ${String(document.schemaVersion)} is not supported.`);
  return normalizeNpcRecipe(document);
}

export type NpcRevision = 1 | 2 | 3 | 4;
export const usesAnatomy = (revision?: number): revision is 3 | 4 => revision === 3 || revision === 4;
export const usesRealism = (revision?: number): revision is 4 => revision === 4;
