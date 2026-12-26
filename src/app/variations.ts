import { RACES, RACE_IDS, normalizeNpcRecipe, resolveNpc, type NpcDna, type NpcRecipe, type NpcSlot, type RaceId } from '../library/index';
import { mixOklch, fromOklch, toOklch } from '../library/color';
import { seedStream, type RandomStream } from '../library/random';
import { settle } from '../library/resolveNpc';
import type { NpcWear } from '../library/catalog';
import { TRAITS, bareOf, recipeWith, valueOf, type Field, type LockId, type Value } from './traits';

export type Strength = 'subtle' | 'balanced' | 'wild';

interface Reach {
  /** How far a number goes, in differences between two people of the same kind. */
  readonly step: number;
  /** Chance that a piece or a style is exchanged. */
  readonly swap: number;
  /** How far a colour goes towards another. */
  readonly tint: number;
  /** Share of a life by which the age moves. */
  readonly years: number;
}

const REACH: Readonly<Record<Strength, Reach>> = {
  subtle: { step: 0.6, swap: 0.22, tint: 0.35, years: 0.12 },
  balanced: { step: 1.2, swap: 0.55, tint: 0.75, years: 0.3 },
  wild: { step: 2.3, swap: 0.95, tint: 1, years: 0.7 }
};
/** Drawn for every one that is shown. The six that differ most are kept. */
const POOL = 24;
/** Draws somebody back to their kind, so that many small steps do not end in a caricature. */
const HOME = 0.12;
/** Salts for those whose traits are borrowed, far from the ones people are given. */
const DONORS = 0x40000000;

const clamp = (value: number, [low, high]: readonly [number, number]): number => Math.min(high, Math.max(low, value));

/** What somebody has of their own stays with them in another age or race: their nose is as much larger than others' as before. */
function carried(field: Field, own: NpcDna, before: NpcDna, after: NpcDna): Value {
  const [value, was, is] = [own, before, after].map((dna) => valueOf(dna, field)) as [Value, Value, Value];
  if (typeof value !== 'number' || typeof was !== 'number' || typeof is !== 'number' || !field.limits) return value === was ? is : value;
  // Nobody brings pointed ears or tusks to a people that has none.
  if (is === 0 && was !== 0 && (field.key === 'ears' || field.key === 'tusks')) return 0;
  return clamp(is + value - was, field.limits);
}

function kindOf(recipe: NpcRecipe, open: (id: LockId) => boolean, reach: Reach, random: RandomStream): NpcRecipe {
  let { race, ageYears } = recipe;
  const share = (years: number, of: RaceId): number => (years - RACES[of].years[0]) / (RACES[of].years[1] - RACES[of].years[0]);
  let life = share(ageYears, race);
  if (open('race') && random.next() < reach.swap) race = random.pick(RACE_IDS.filter((id) => id !== recipe.race));
  if (open('age')) life = Math.min(1.15, Math.max(0, life + random.between(-1, 1) * reach.years));
  const [adult, old] = RACES[race].years;
  if (race !== recipe.race || open('age')) ageYears = Math.round(adult + (old - adult) * life);
  return normalizeNpcRecipe({ ...recipe, race, ageYears });
}

function candidate(recipe: NpcRecipe, own: NpcDna, before: NpcDna, open: (id: LockId) => boolean, reach: Reach, random: RandomStream): NpcRecipe {
  const kind = kindOf(recipe, open, reach, random);
  const bare = bareOf(kind);
  const after = resolveNpc(bare);
  const donor = (): NpcDna => resolveNpc({ ...bare, seedSalt: DONORS + Math.floor(random.next() * DONORS) });
  const [one, other] = [donor(), donor()];
  const dyed = random.next() < Math.max(0.5, reach.swap);
  const values = new Map<Field, Value>();
  for (const field of TRAITS) {
    let value = carried(field, own, before, after);
    if (open(field.group)) {
      const [given, taken] = [valueOf(one, field), valueOf(other, field)];
      if (typeof value === 'number' && typeof given === 'number' && typeof taken === 'number' && field.limits) value = clamp(value + (given - taken) * reach.step + (given - value) * HOME, field.limits);
      else if (field.section === 'palette') value = dyed ? fromOklch(mixOklch(toOklch(String(value)), toOklch(String(given)), reach.tint)) : value;
      else if (random.next() < reach.swap) value = given;
    }
    values.set(field, value);
  }
  const worn = TRAITS.filter(({ section }) => section === 'wear');
  const settled = settle(Object.fromEntries(worn.map((field) => [field.key, values.get(field)])) as unknown as NpcWear);
  if (open('wear')) for (const field of worn) values.set(field, settled[field.key as NpcSlot]);
  return recipeWith(kind, (field) => values.get(field) as Value);
}

const PIECE_WEIGHT: Readonly<Partial<Record<string, number>>> = { top: 2, over: 2, back: 1.5, head: 2, style: 2, beard: 1.5 };

/** How different two people look, roughly: 1 is a hat, or a nose from one end to the other. */
export function difference(a: NpcDna, b: NpcDna): number {
  let sum = a.race === b.race ? 0 : 6;
  for (const field of TRAITS) {
    const [x, y] = [valueOf(a, field), valueOf(b, field)];
    if (field.limits) sum += (Math.abs(Number(x) - Number(y)) / (field.limits[1] - field.limits[0])) * (field.section === 'body' ? 3 : 1);
    else if (field.section === 'palette') {
      const [from, to] = [toOklch(String(x)), toOklch(String(y))];
      const turn = ((from.h - to.h) * Math.PI) / 180;
      sum += 4 * Math.hypot(from.l - to.l, Math.sqrt(Math.max(0, from.c ** 2 + to.c ** 2 - 2 * from.c * to.c * Math.cos(turn))));
    } else if (x !== y) sum += PIECE_WEIGHT[field.key] ?? 1;
  }
  return sum;
}

/**
 * `count` people near somebody, as unlike one another as the reach allows. Whatever is locked stays.
 * The same person, locks and round always give the same ones.
 */
export function variationsOf(recipe: NpcRecipe, locked: (id: LockId) => boolean, strength: Strength, round = 0, count = 6): NpcRecipe[] {
  const open = (id: LockId): boolean => !locked(id);
  if (!open('race') && !open('age') && !TRAITS.some(({ group }) => open(group))) return [];
  const [own, before] = [resolveNpc(recipe), resolveNpc(bareOf(recipe))];
  const random = seedStream(JSON.stringify(recipe), `variations.${strength}`, round);
  const pool = Array.from({ length: POOL }, () => candidate(recipe, own, before, open, REACH[strength], random)).map((next) => ({ next, dna: resolveNpc(next), gap: 0 }));
  for (const entry of pool) entry.gap = difference(entry.dna, own);
  const chosen: NpcRecipe[] = [];
  while (chosen.length < count && pool.length > 0) {
    const best = pool.reduce((most, entry) => (entry.gap > most.gap ? entry : most));
    if (best.gap < 0.02) break;
    chosen.push(best.next);
    pool.splice(pool.indexOf(best), 1);
    for (const entry of pool) entry.gap = Math.min(entry.gap, difference(entry.dna, best.dna));
  }
  return chosen;
}
