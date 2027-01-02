import { NPC_BEARDS, NPC_HAIR, NPC_PATTERNS, NPC_PIECES, type BeardStyle, type ClothPattern, type FaceShape, type HairStyle, type NpcSlot, type NpcWear, type RaceId, type WorkId } from './catalog';
import type { BodyForm } from './forms';

export interface NpcBody {
  /** What is under the trunk, as their people have it. Left out, it is two legs. */
  readonly form?: BodyForm;
  /** Metres, standing straight. */
  readonly height: number;
  /** Thin -1 to heavy 1. */
  readonly build: number;
  /** 0 soft to 1 strong. */
  readonly muscle: number;
  /** Bones of a heavier folk, 0 to 1: a thick waist, narrow hips, broad joints. Left out, none. */
  readonly heavy?: number;
  /** 0 man to 1 woman. */
  readonly feminine: number;
  readonly width: number;
  readonly shoulders: number;
  readonly hips: number;
  readonly belly: number;
  readonly chest: number;
  readonly legs: number;
  readonly arms: number;
  readonly hands: number;
  readonly head: number;
  readonly neck: number;
}

export interface NpcSkin {
  readonly wrinkles: number;
  readonly freckles: number;
  readonly scars: number;
}

export interface NpcHair {
  readonly style: HairStyle;
  readonly beard: BeardStyle;
  readonly brows: number;
  readonly volume: number;
}

/** Colours as `#rrggbb`. */
export interface NpcPalette {
  readonly skin: string;
  readonly hair: string;
  readonly iris: string;
  readonly main: string;
  readonly second: string;
  readonly trim: string;
  readonly leather: string;
  readonly metal: string;
}

export interface NpcCloth {
  readonly pattern: ClothPattern;
  readonly patternSize: number;
  /** 0 new to 1 threadbare. */
  readonly wear: number;
  /** How far up the mud reaches, as a share of the body. */
  readonly dirt: number;
}

export interface NpcManner {
  readonly stoop: number;
  readonly crouch: number;
  /** 0.7 weary to 1.3 brisk. */
  readonly energy: number;
  readonly work: WorkId;
  /** Where in a movement they are when others begin it, 0 to 1. */
  readonly phase: number;
}

/** What is on one side of somebody and not on the other. */
export interface NpcMarks {
  /** How far the halves of the face differ: 0 mirrored, 1 crooked. */
  readonly uneven: number;
  readonly eye: (typeof NPC_EYES)[number];
  readonly ear: (typeof NPC_EARS)[number];
  readonly tusk: (typeof NPC_TUSKS)[number];
  readonly shoulder: (typeof NPC_SHOULDERS)[number];
}
export const NPC_EYES = ['both', 'patchLeft', 'patchRight', 'blindLeft', 'blindRight'] as const;
export const NPC_EARS = ['whole', 'tornLeft', 'tornRight'] as const;
export const NPC_TUSKS = ['whole', 'brokenLeft', 'brokenRight'] as const;
export const NPC_SHOULDERS = ['none', 'left', 'right'] as const;

/** Somebody decided to the last detail: what the geometry, the material and the movements are made from. */
export interface NpcDna {
  readonly appearance?: import('./appearance').Appearance;
  readonly race: RaceId;
  /** Tells apart people who are otherwise alike, in the noise of cloth and skin: 0 to 1. */
  readonly seed: number;
  readonly body: NpcBody;
  readonly face: FaceShape;
  readonly skin: NpcSkin;
  readonly hair: NpcHair;
  readonly wear: NpcWear;
  readonly palette: NpcPalette;
  readonly cloth: NpcCloth;
  readonly manner: NpcManner;
  readonly marks: NpcMarks;
}

type Section = 'body' | 'face' | 'skin' | 'hair' | 'wear' | 'palette' | 'cloth' | 'manner' | 'marks';
export type NpcDnaOverrides = { readonly [Key in Section]?: Partial<NpcDna[Key]> | undefined };

/** What each number may be. */
export const NPC_LIMITS = {
  body: { height: [0.8, 3.3], build: [-1, 1], muscle: [0, 1], feminine: [0, 1], width: [0.7, 1.6], shoulders: [0.75, 1.4], hips: [0.75, 1.35], belly: [0, 1], chest: [0, 1], legs: [0.75, 1.15], arms: [0.85, 1.25], hands: [0.8, 1.45], head: [0.85, 1.45], neck: [0.7, 1.6] },
  face: { width: [0, 1], jaw: [0, 1], chin: [0, 1], cheeks: [0, 1], brow: [0, 1], nose: [0, 1], noseWidth: [0, 1], eyes: [0, 1], mouth: [0, 1], lips: [0, 1], ears: [0, 1], earSpread: [0, 1], tusks: [0, 1] },
  skin: { wrinkles: [0, 1], freckles: [0, 1], scars: [0, 1] },
  hair: { brows: [0, 1], volume: [0.5, 1.6] },
  cloth: { patternSize: [0.4, 2.5], wear: [0, 1], dirt: [0, 1] },
  manner: { stoop: [0, 1], crouch: [0, 0.6], energy: [0.6, 1.4], phase: [0, 1] },
  marks: { uneven: [0, 1] }
} as const;

const NAMES: Readonly<Record<string, readonly string[]>> = {
  ...Object.fromEntries(Object.entries(NPC_PIECES).map(([slot, pieces]) => [`wear.${slot}`, pieces])),
  'hair.style': NPC_HAIR,
  'hair.beard': NPC_BEARDS,
  'cloth.pattern': NPC_PATTERNS,
  'manner.work': ['none', 'hammer', 'tend', 'pray', 'guard'],
  'marks.eye': NPC_EYES,
  'marks.ear': NPC_EARS,
  'marks.tusk': NPC_TUSKS,
  'marks.shoulder': NPC_SHOULDERS
};
const PALETTE = ['skin', 'hair', 'iris', 'main', 'second', 'trim', 'leather', 'metal'];

function checked(section: string, key: string, value: unknown): unknown {
  const limits = (NPC_LIMITS as Record<string, Record<string, readonly [number, number]>>)[section]?.[key];
  if (limits) {
    if (typeof value !== 'number' || !Number.isFinite(value)) throw new Error(`${section}.${key} has to be a number.`);
    return Math.min(limits[1], Math.max(limits[0], value));
  }
  const names = NAMES[`${section}.${key}`];
  if (names) {
    if (!names.includes(value as string)) throw new Error(`Unknown ${section}.${key}: ${String(value)}.`);
    return value;
  }
  if (section === 'palette' && PALETTE.includes(key)) {
    if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/iu.test(value)) throw new Error(`palette.${key} has to be a colour such as #7a5238.`);
    return value.toLowerCase();
  }
  throw new Error(`Unknown field: ${section}.${key}.`);
}

/** `base` with every field of `changes` over it, checked and held within its limits. */
export function mergeDna<T extends NpcDnaOverrides>(base: T, changes: NpcDnaOverrides): T {
  const result: Record<string, unknown> = { ...base };
  for (const [section, fields] of Object.entries(changes)) {
    if (fields === undefined) continue;
    if (!['body', 'face', 'skin', 'hair', 'wear', 'palette', 'cloth', 'manner', 'marks'].includes(section)) throw new Error(`Unknown section: ${section}.`);
    const entries = Object.entries(fields).filter(([, value]) => value !== undefined).map(([key, value]) => [key, checked(section, key, value)]);
    if (entries.length > 0) result[section] = { ...(base as Record<string, object | undefined>)[section], ...Object.fromEntries(entries) };
  }
  return result as T;
}

export const pieceIn = <Slot extends NpcSlot>(slot: Slot, id: string): NpcWear[Slot] => {
  if (!(NPC_PIECES[slot] as readonly string[]).includes(id)) throw new Error(`Unknown wear.${slot}: ${id}.`);
  return id as NpcWear[Slot];
};
