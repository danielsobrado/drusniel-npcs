import { seedStream } from '../random';
import { CREATURES, type CreatureKind } from './catalog';
import { CREATURE_LIMITS, isCreatureKind, mergeCreature, type CreatureBody, type CreatureDna, type CreatureFeatures, type CreatureOverrides } from './CreatureDna';

/** Everything that decides one animal or monster. The same recipe always gives the same one. */
export interface CreatureRecipe {
  readonly creatureId: string;
  readonly kind: CreatureKind;
  readonly seedSalt: number;
  readonly overrides: CreatureOverrides;
}

export interface CreatureRecipeInput {
  readonly creatureId: string;
  readonly kind: CreatureKind;
  readonly seedSalt?: number | undefined;
  readonly overrides?: CreatureOverrides | undefined;
}

export const CREATURE_DOCUMENT = 'drusniel-creature';
const VERSION = 1;

/** Checks a recipe and fills in what it leaves out. Throws an Error that names the wrong field. */
export function normalizeCreatureRecipe(input: CreatureRecipeInput): CreatureRecipe {
  if ('revision' in input && input.revision === 4) throw new Error('Realism requires a humanoid.');
  const { creatureId, kind, seedSalt = 0, overrides = {} } = input;
  if (typeof creatureId !== 'string' || creatureId === '') throw new Error('creatureId has to be a text that is not empty.');
  if (!isCreatureKind(kind)) throw new Error(`Unknown kind: ${String(kind)}.`);
  if (typeof seedSalt !== 'number' || !Number.isFinite(seedSalt)) throw new Error('seedSalt has to be a number.');
  return { creatureId, kind, seedSalt: Math.min(0x7fffffff, Math.max(0, Math.round(seedSalt))), overrides: mergeCreature({}, overrides) };
}

export const serializeCreatureRecipe = (recipe: CreatureRecipe): string => JSON.stringify({ format: CREATURE_DOCUMENT, schemaVersion: VERSION, ...recipe });

export function parseCreatureRecipe(text: string): CreatureRecipe {
  const document = JSON.parse(text) as (CreatureRecipeInput & { format?: unknown; schemaVersion?: unknown }) | null;
  if (document?.format !== CREATURE_DOCUMENT) throw new Error('This is not a recipe of a creature.');
  if (document.schemaVersion !== VERSION) throw new Error(`Recipe version ${String(document.schemaVersion)} is not supported.`);
  return normalizeCreatureRecipe(document);
}

/** From a recipe to every measure and colour. A pure function. */
export function resolveCreature({ creatureId, kind, seedSalt, overrides }: CreatureRecipe): CreatureDna {
  const row = CREATURES[kind];
  const stream = (name: string) => seedStream(creatureId, `creature.${name}`, seedSalt);
  const shape = stream('shape');
  const vary = <T extends CreatureBody | CreatureFeatures>(section: 'body' | 'features', values: T): T => Object.fromEntries(Object.entries(values).map(([key, value]: [string, number]) => {
    const [least, most] = (CREATURE_LIMITS[section] as Record<string, readonly [number, number]>)[key]!;
    // Angles have no size of their own to be a share of.
    const spread = key === 'neckRise' || key === 'nod' || key === 'tailRise' ? 90 * row.spread * 0.6 : Math.abs(value) * row.spread;
    const drawn = shape.around(value, spread);
    return [key, value === 0 ? 0 : Math.min(most, Math.max(least, drawn))];
  })) as unknown as T;
  const body = vary('body', row.body);
  const features = vary('features', row.features);
  const [coat, belly, mark] = stream('coat').pick(row.coats);
  const hide = stream('hide');
  const manner = stream('manner');
  const marks = stream('marks');
  const lost = <T extends string>(whole: T, left: T, right: T, share: number): T => {
    const draw = marks.next();
    return draw < share / 2 ? left : draw < share ? right : whole;
  };
  const rough = row.group === 'tame' ? 0.03 : 0.12;
  return mergeCreature<CreatureDna>({
    kind, seed: stream('seed').next(), body, features, form: row.form,
    palette: { coat, belly, mark, ...row.colours },
    hide: { dirt: Math.min(1, Math.max(0, hide.around(0.22, 0.16))), scars: Math.min(1, Math.max(0, hide.around(rough * 2 - 0.1, 0.25))), patternSize: hide.between(0.75, 1.35) },
    manner: { energy: row.manner.energy * manner.between(0.95, 1.05), run: row.manner.run, phase: manner.next() },
    marks: { ear: lost('whole', 'tornLeft', 'tornRight', rough), horn: row.form.horn === 'none' ? 'whole' : lost('whole', 'brokenLeft', 'brokenRight', rough), eye: lost('both', 'blindLeft', 'blindRight', rough * 0.4) }
  }, overrides);
}
