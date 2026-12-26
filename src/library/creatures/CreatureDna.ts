import { CREATURE_KINDS, type CreatureKind } from './catalog';

/** Measures in shoulder heights, but for `height`, which is in metres. Angles are degrees. */
export interface CreatureBody {
  readonly height: number;
  readonly length: number;
  /** Depth of the chest, and of the flank against it. */
  readonly chest: number;
  readonly belly: number;
  readonly width: number;
  readonly rump: number;
  readonly hump: number;
  readonly neck: number;
  readonly neckRise: number;
  readonly neckThick: number;
  readonly head: number;
  /** How far the nose points down. */
  readonly nod: number;
  /** Share of the head that is muzzle. */
  readonly muzzle: number;
  readonly snout: number;
  /** How stout the legs are. */
  readonly legs: number;
  /** Height of the heel: low for those who walk on their soles. */
  readonly hock: number;
  readonly tail: number;
  readonly tailRise: number;
  readonly tailThick: number;
  /** Reach of one wing. None at 0. */
  readonly wings: number;
}

export interface CreatureFeatures {
  readonly ears: number;
  readonly horns: number;
  readonly tusks: number;
  readonly mane: number;
  readonly spikes: number;
}

export const CREATURE_FORMS = {
  stands: ['four', 'two'],
  foot: ['paw', 'hoof', 'claw'],
  ear: ['pointed', 'round', 'drop'],
  horn: ['none', 'ox', 'ram', 'stag', 'spike'],
  tail: ['bushy', 'tuft', 'hair', 'spade'],
  mane: ['ruff', 'bristle', 'fall'],
  coat: ['fur', 'wool', 'scale'],
  pattern: ['plain', 'stripes', 'spots', 'patches', 'saddle']
} as const;
export type CreatureForm = { readonly [Key in keyof typeof CREATURE_FORMS]: (typeof CREATURE_FORMS)[Key][number] };

/** Colours as `#rrggbb`. */
export interface CreaturePalette {
  readonly coat: string;
  readonly belly: string;
  readonly mark: string;
  readonly skin: string;
  readonly horn: string;
  readonly eye: string;
  readonly wing: string;
}

export interface CreatureHide {
  readonly dirt: number;
  readonly scars: number;
  readonly patternSize: number;
}

export interface CreatureManner {
  readonly energy: number;
  readonly run: 'trot' | 'gallop';
  readonly phase: number;
}

/** What one side has and the other lacks. */
export interface CreatureMarks {
  readonly ear: 'whole' | 'tornLeft' | 'tornRight';
  readonly horn: 'whole' | 'brokenLeft' | 'brokenRight';
  readonly eye: 'both' | 'blindLeft' | 'blindRight';
}

/** An animal or a monster, decided to the last detail. */
export interface CreatureDna {
  readonly kind: CreatureKind;
  readonly seed: number;
  readonly body: CreatureBody;
  readonly features: CreatureFeatures;
  readonly form: CreatureForm;
  readonly palette: CreaturePalette;
  readonly hide: CreatureHide;
  readonly manner: CreatureManner;
  readonly marks: CreatureMarks;
}

const SECTIONS = ['body', 'features', 'form', 'palette', 'hide', 'manner', 'marks'] as const;
type Section = (typeof SECTIONS)[number];
export type CreatureOverrides = { readonly [Key in Section]?: Partial<CreatureDna[Key]> | undefined };

export const CREATURE_LIMITS = {
  body: { height: [0.25, 4], length: [0.7, 1.7], chest: [0.3, 0.68], belly: [0.5, 1.15], width: [0.2, 0.7], rump: [0.7, 1.3], hump: [0, 1], neck: [0.15, 1.2], neckRise: [-15, 75], neckThick: [0.6, 1.9], head: [0.24, 0.65], nod: [0, 60], muzzle: [0.3, 0.68], snout: [0.6, 1.35], legs: [0.6, 2], hock: [0.09, 0.36], tail: [0.08, 1.8], tailRise: [-88, 45], tailThick: [0.1, 1.2], wings: [0, 2] },
  features: { ears: [0, 1], horns: [0, 1], tusks: [0, 1], mane: [0, 1], spikes: [0, 1] },
  hide: { dirt: [0, 1], scars: [0, 1], patternSize: [0.4, 2.5] },
  manner: { energy: [0.6, 1.4], phase: [0, 1] }
} as const;

const NAMES: Readonly<Record<string, readonly string[]>> = {
  ...Object.fromEntries(Object.entries(CREATURE_FORMS).map(([key, names]) => [`form.${key}`, names])),
  'manner.run': ['trot', 'gallop'],
  'marks.ear': ['whole', 'tornLeft', 'tornRight'],
  'marks.horn': ['whole', 'brokenLeft', 'brokenRight'],
  'marks.eye': ['both', 'blindLeft', 'blindRight']
};
export const creatureNames = (field: string): readonly string[] => NAMES[field] ?? [];
const COLOURS = ['coat', 'belly', 'mark', 'skin', 'horn', 'eye', 'wing'];

function checked(section: Section, key: string, value: unknown): unknown {
  const limits = (CREATURE_LIMITS as Partial<Record<Section, Record<string, readonly [number, number]>>>)[section]?.[key];
  if (limits) {
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`${section}.${key} has to be a number.`);
    return Math.min(limits[1], Math.max(limits[0], value));
  }
  const names = NAMES[`${section}.${key}`];
  if (names) {
    if (!names.includes(value as string)) throw new Error(`Unknown ${section}.${key}: ${String(value)}.`);
    return value;
  }
  if (section === 'palette' && COLOURS.includes(key)) {
    if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/iu.test(value)) throw new Error(`palette.${key} has to be a colour such as #7a5238.`);
    return value.toLowerCase();
  }
  throw new Error(`Unknown field: ${section}.${key}.`);
}

/** `base` with every field of `changes` over it, checked and held within its limits. */
export function mergeCreature<T extends CreatureOverrides>(base: T, changes: CreatureOverrides): T {
  const result: Record<string, unknown> = { ...base };
  for (const [name, fields] of Object.entries(changes)) {
    if (fields === undefined) continue;
    const section = name as Section;
    if (!SECTIONS.includes(section)) throw new Error(`Unknown section: ${name}.`);
    const entries = Object.entries(fields).filter(([, value]) => value !== undefined).map(([key, value]) => [key, checked(section, key, value)]);
    if (entries.length > 0) result[section] = { ...base[section], ...Object.fromEntries(entries) };
  }
  return result as T;
}

export const isCreatureKind = (id: unknown): id is CreatureKind => (CREATURE_KINDS as readonly unknown[]).includes(id);
