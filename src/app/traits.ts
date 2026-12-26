import { NPC_LIMITS, NPC_SLOTS, normalizeNpcRecipe, resolveNpc, type NpcDna, type NpcRecipe } from '../library/index';

/** Groups of the inspector that a recipe holds, and the fields each one sets. */
const FIELDS = {
  features: { face: ['width', 'jaw', 'chin', 'cheeks', 'brow', 'nose', 'noseWidth', 'eyes', 'mouth', 'lips', 'ears', 'earSpread', 'tusks'] },
  hair: { hair: ['style', 'beard', 'volume', 'brows'] },
  skin: { skin: ['wrinkles', 'freckles', 'scars'] },
  marks: { marks: ['uneven', 'eye', 'ear', 'tusk', 'shoulder'] },
  'person-colours': { palette: ['skin', 'hair', 'iris'] },
  build: { body: ['height', 'build', 'muscle', 'belly', 'chest'] },
  proportions: { body: ['head', 'neck', 'shoulders', 'width', 'hips', 'legs', 'arms', 'hands'] },
  posture: { manner: ['stoop', 'crouch'] },
  wear: { wear: NPC_SLOTS },
  cloth: { cloth: ['pattern', 'patternSize', 'wear', 'dirt'] },
  dyes: { palette: ['main', 'second', 'trim', 'leather', 'metal'] }
} as const satisfies Readonly<Record<string, { readonly [Section in keyof NpcDna]?: readonly string[] }>>;

export type TraitGroup = keyof typeof FIELDS;
/** Race and age belong to nobody's group: they decide what all the others are drawn from. */
export type LockId = TraitGroup | 'race' | 'age';
export type Value = number | string;

export interface Field {
  readonly group: TraitGroup;
  readonly section: keyof NpcDna;
  readonly key: string;
  /** What a number may be. Names and colours have none. */
  readonly limits: readonly [number, number] | null;
}

export const TRAITS: readonly Field[] = Object.entries(FIELDS).flatMap(([group, sections]) =>
  Object.entries(sections).flatMap(([section, keys]) => (keys as readonly string[]).map((key) => ({
    group: group as TraitGroup, section: section as keyof NpcDna, key,
    limits: (NPC_LIMITS as unknown as Record<string, Record<string, readonly [number, number]> | undefined>)[section]?.[key] ?? null
  }))));

export interface Domain {
  readonly id: string;
  readonly label: string;
  readonly locks: readonly LockId[];
}

/** What somebody can hold on to while the rest is varied. */
export const DOMAINS: readonly Domain[] = [
  { id: 'race', label: 'Race', locks: ['race'] },
  { id: 'age', label: 'Age', locks: ['age'] },
  { id: 'face', label: 'Face', locks: ['features', 'hair', 'skin', 'marks', 'person-colours'] },
  { id: 'body', label: 'Body', locks: ['build', 'proportions', 'posture'] },
  { id: 'clothes', label: 'Clothes', locks: ['wear'] },
  { id: 'colours', label: 'Colours', locks: ['dyes', 'cloth'] }
];

export const isTraitGroup = (id: string): id is TraitGroup => Object.hasOwn(FIELDS, id);

export const valueOf = (dna: NpcDna, { section, key }: Field): Value => (dna[section] as unknown as Record<string, Value>)[key] as Value;
export const bareOf = (recipe: NpcRecipe): NpcRecipe => ({ ...recipe, overrides: {} });

const DIGITS = 1000;
const same = (a: Value, b: Value): boolean => (typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 0.5 / DIGITS : a === b);

/** The recipe whose person has the given traits: what differs from the draw is written down, the rest is left to it. */
export function recipeWith(recipe: NpcRecipe, values: (field: Field) => Value): NpcRecipe {
  const drawn = resolveNpc(bareOf(recipe));
  const overrides: Record<string, Record<string, Value>> = {};
  for (const [section, fields] of Object.entries(recipe.overrides)) {
    const kept = Object.entries(fields ?? {}).filter(([key]) => !TRAITS.some((field) => field.section === section && field.key === key));
    if (kept.length > 0) overrides[section] = Object.fromEntries(kept) as Record<string, Value>;
  }
  for (const field of TRAITS) {
    const value = values(field);
    if (!same(value, valueOf(drawn, field))) (overrides[field.section] ??= {})[field.key] = typeof value === 'number' ? Math.round(value * DIGITS) / DIGITS : value;
  }
  return normalizeNpcRecipe({ ...recipe, overrides: overrides as NpcRecipe['overrides'] });
}

/** Groups in which two people differ. */
export function changedGroups(a: NpcDna, b: NpcDna): Set<TraitGroup> {
  return new Set(TRAITS.filter((field) => !same(valueOf(a, field), valueOf(b, field))).map(({ group }) => group));
}
