import { CREATURE_KINDS, RACES, RACE_IDS, normalizeCreatureRecipe, normalizeNpcRecipe, type BeingRecipe, type NpcDnaOverrides, type NpcLevel, type RaceId } from '../src/library/index';
import { NPC_PRESETS, presetRecipe } from '../src/library/presets';
import raw from './quality-tests.generated.json';

interface Named {
  readonly id: string;
  readonly race?: RaceId;
  readonly overrides: NpcDnaOverrides;
}
interface QualityTests {
  readonly budgets: Readonly<Record<'trade' | 'creature', Readonly<Record<NpcLevel, { readonly most: number; readonly p95: number }>>>>;
  readonly sweep: { readonly phases: number };
  readonly pairs: readonly Named[];
  readonly extremes: readonly Named[];
}
export const QUALITY_TESTS = raw as unknown as QualityTests;

export interface Fixture {
  readonly id: string;
  readonly recipe: BeingRecipe;
}

/** The 74 of the audit at d539eaa. Their ids are fixed: every measurement is of these. */
export const TRADES: readonly Fixture[] = NPC_PRESETS.map(({ id }) => ({ id, recipe: normalizeNpcRecipe(presetRecipe(id, `audit-${id}`)) }));
export const BEASTS: readonly Fixture[] = CREATURE_KINDS.map((kind) => ({ id: kind, recipe: normalizeCreatureRecipe({ kind, creatureId: `audit-${kind}` }) }));

const AGES = { adult: 0, midlife: 0.5, old: 1 } as const;
/** Every race grown, in the middle of life and old, as man and woman. */
export const FOLK: readonly Fixture[] = RACE_IDS.flatMap((race) => Object.entries(AGES).flatMap(([age, share]) => [0, 1].map((sexPresentation) => {
  const [grown, old] = RACES[race].years;
  const id = `${race}-${age}-${sexPresentation === 0 ? 'man' : 'woman'}`;
  return { id, recipe: normalizeNpcRecipe({ npcId: `folk-${id}`, race, sexPresentation, ageYears: grown + (old - grown) * share }) };
})));
export const HARD: readonly Fixture[] = [...QUALITY_TESTS.pairs, ...QUALITY_TESTS.extremes].map(({ id, race = 'human', overrides }) => ({ id, recipe: normalizeNpcRecipe({ npcId: `hard-${id}`, race, overrides }) }));

/** The value a share of a list does not exceed, by nearest rank. */
export const rankOf = (list: readonly number[], share: number): number => [...list].sort((a, b) => a - b)[Math.ceil(share * list.length) - 1]!;
