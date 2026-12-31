import { CULTURES, CULTURE_IDS, PROFESSIONS, PROFESSION_IDS, RACES, type CultureId, type RaceId } from './catalog';
import { CREATURES, CREATURE_KINDS, type CreatureKind } from './creatures/catalog';
import type { CreatureRecipeInput } from './creatures/CreatureRecipe';
import type { NpcRecipeInput } from './NpcRecipe';
import { seedStream } from './random';

export interface NpcPreset {
  readonly id: string;
  readonly label: string;
  /** The realm it belongs to; none for trades found everywhere. */
  readonly culture: CultureId | null;
}

/** Every trade there is to start from, by the ids the world builder gives them. */
export const NPC_PRESETS: readonly NpcPreset[] = PROFESSION_IDS.map((id) => ({ id, label: PROFESSIONS[id]!.label, culture: PROFESSIONS[id]!.culture ?? null }));

/** Somebody of a trade. The race and the sex are drawn from the realm unless the trade says otherwise. */
export function presetRecipe(id: string, npcId: string, culture?: CultureId): NpcRecipeInput {
  const trade = PROFESSIONS[id];
  if (!trade) throw new Error(`Unknown profession: ${id}.`);
  const realm = trade.culture ?? culture ?? 'lumeshire';
  const who = seedStream(npcId, 'who');
  const race = trade.race ?? (who.weighted(CULTURES[realm].races as Record<string, number>) as RaceId);
  const [adult, old] = RACES[race].years;
  const age = trade.age ?? Math.min(1, Math.max(0, who.around(0.38, 0.4)));
  return {
    npcId, race,
    sexPresentation: trade.sex ?? (who.next() < 0.5 ? 0 : 1),
    ageYears: Math.round(adult + (old - adult) * age),
    context: { profession: id, culture: realm }
  };
}

/** The people of a town: `count` recipes, the same ones every time for the same name. */
export function townsfolk(town: string, culture: CultureId, count: number): NpcRecipeInput[] {
  if (!CULTURE_IDS.includes(culture)) throw new Error(`Unknown culture: ${culture}.`);
  const trades = NPC_PRESETS.filter((preset) => !PROFESSIONS[preset.id]!.outlaw && (preset.culture === null || preset.culture === culture));
  // The realm's own trades are seen more often than those found everywhere.
  const weights = Object.fromEntries(trades.map((preset) => [preset.id, preset.culture ? 2 : 1]));
  return Array.from({ length: count }, (_, i) => {
    const npcId = `${town}-${i}`;
    return presetRecipe(seedStream(npcId, 'trade').weighted(weights), npcId, culture);
  });
}

/** The animals of a town: `count` recipes of the kinds its realm keeps. */
export function livestock(town: string, culture: CultureId, count: number): CreatureRecipeInput[] {
  const weights = Object.fromEntries(CREATURE_KINDS.flatMap((kind) => {
    const weight = CREATURES[kind].realms?.[culture];
    return weight ? [[kind, weight] as const] : [];
  }));
  if (Object.keys(weights).length === 0) return [];
  return Array.from({ length: count }, (_, i) => {
    const creatureId = `${town}-animal-${i}`;
    return { creatureId, kind: seedStream(creatureId, 'kind').weighted(weights) as CreatureKind };
  });
}
