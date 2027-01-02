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

const R2_A = 0.7548776662466927;
const R2_B = 0.5698402909980532;

function buildPreset(id: string, npcId: string, culture?: CultureId, cohort?: { readonly sex: number; readonly age: number }): NpcRecipeInput {
  const trade = PROFESSIONS[id];
  if (!trade) throw new Error(`Unknown profession: ${id}.`);
  const realm = trade.culture ?? culture ?? 'lumeshire';
  const who = seedStream(npcId, 'who');
  const race = trade.race ?? (who.weighted(CULTURES[realm].races as Record<string, number>) as RaceId);
  const [adult, old] = RACES[race].years;
  const age = trade.age ?? (cohort ? cohort.age : Math.min(1, Math.max(0, who.around(0.38, 0.4))));
  const sexPresentation = trade.sex ?? (cohort ? cohort.sex : (who.next() < 0.5 ? 0 : 1));
  return {
    npcId, race,
    sexPresentation,
    ageYears: Math.round(adult + (old - adult) * age),
    context: { profession: id, culture: realm }
  };
}

/** Somebody of a trade. The race and the sex are drawn from the realm unless the trade says otherwise. */
export function presetRecipe(id: string, npcId: string, culture?: CultureId): NpcRecipeInput {
  return buildPreset(id, npcId, culture);
}

/** Stratified without-replacement trade deck so a town never clumps into duplicate trades. */
function stratifiedTrades(trades: readonly NpcPreset[], count: number, stream: ReturnType<typeof seedStream>): string[] {
  const base: string[] = [];
  for (const preset of trades) {
    base.push(preset.id);
    if (preset.culture) base.push(preset.id);
  }
  const picked: string[] = [];
  let bag: string[] = [];
  for (let i = 0; i < count; i += 1) {
    if (bag.length === 0) {
      bag = base.slice();
      for (let j = bag.length - 1; j > 0; j -= 1) {
        const k = Math.floor(stream.next() * (j + 1));
        [bag[j], bag[k]] = [bag[k]!, bag[j]!];
      }
    }
    const prev = picked[picked.length - 1];
    let pick = bag.length - 1;
    if (prev !== undefined && bag[pick] === prev) {
      const alt = bag.findIndex((id) => id !== prev);
      if (alt >= 0) pick = alt;
    }
    const [chosen] = bag.splice(pick, 1);
    picked.push(chosen!);
  }
  return picked;
}

/** The people of a town: `count` recipes, the same ones every time for the same name. */
export function townsfolk(town: string, culture: CultureId, count: number): NpcRecipeInput[] {
  if (!CULTURE_IDS.includes(culture)) throw new Error(`Unknown culture: ${culture}.`);
  const trades = NPC_PRESETS.filter((preset) => !PROFESSIONS[preset.id]!.outlaw && (preset.culture === null || preset.culture === culture));
  const deck = stratifiedTrades(trades, count, seedStream(`${town}:${culture}`, 'town-trades'));
  const cohort = seedStream(`${town}:${culture}`, 'cohort');
  const offsetSex = cohort.next();
  const offsetAge = cohort.next();
  return Array.from({ length: count }, (_, i) => {
    const npcId = `${town}-${i}`;
    const sex = ((offsetSex + i * R2_A) % 1) < 0.5 ? 0 : 1;
    const u = (offsetAge + i * R2_B) % 1;
    const age = 0.06 + 0.86 * u;
    return buildPreset(deck[i]!, npcId, culture, { sex, age });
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
