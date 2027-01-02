import racesRaw from '../config/races.generated.json';
import wardrobeRaw from '../config/wardrobe.generated.json';
import type { BodyForm } from './forms';

export type RaceId = 'human' | 'elf' | 'darkElf' | 'dwarf' | 'goblin' | 'orc' | 'gnome' | 'giant' | 'rakhnid' | 'serpent';
export type CultureId = 'lumeshire' | 'zuraldi' | 'stonehold' | 'frostgard' | 'elenoria' | 'grukmar' | 'umbrakor' | 'contia' | 'wyrmreach';
export type ClimateId = 'cold' | 'mild' | 'hot';
export type WorkId = 'none' | 'hammer' | 'tend' | 'pray' | 'guard';

/** Every piece there is, by slot. The first is what a slot falls back to. */
export const NPC_PIECES = {
  top: ['tunic', 'shirt', 'vest', 'robe', 'dress', 'padded', 'mail', 'plate'],
  legs: ['trousers', 'bare'],
  feet: ['shoes', 'boots', 'wraps', 'bare'],
  over: ['none', 'apron', 'tabard', 'shawl', 'mantle'],
  back: ['none', 'cape', 'backpack', 'sack', 'quiver'],
  head: ['none', 'cap', 'hood', 'coif', 'headscarf', 'strawHat', 'wideHat', 'pointedHat', 'circlet', 'helmet', 'minerHelmet'],
  waist: ['none', 'belt', 'sash', 'pouches'],
  hands: ['bare', 'gloves', 'bracers'],
  right: ['none', 'staff', 'spear', 'hammer', 'crook', 'cane', 'pick', 'axe', 'fork', 'knife'],
  left: ['none', 'book', 'basket', 'shield', 'lantern']
} as const;

export type NpcSlot = keyof typeof NPC_PIECES;
export type NpcWear = { readonly [Slot in NpcSlot]: (typeof NPC_PIECES)[Slot][number] };
export const NPC_SLOTS = Object.keys(NPC_PIECES) as readonly NpcSlot[];

export const NPC_HAIR = ['bald', 'cropped', 'short', 'swept', 'bob', 'long', 'ponytail', 'braid', 'bun', 'mohawk', 'wild'] as const;
export const NPC_BEARDS = ['none', 'stubble', 'short', 'moustache', 'goatee', 'full', 'long', 'braided'] as const;
export const NPC_PATTERNS = ['plain', 'stripe', 'check', 'diamond', 'leaf'] as const;
export type HairStyle = (typeof NPC_HAIR)[number];
export type BeardStyle = (typeof NPC_BEARDS)[number];
export type ClothPattern = (typeof NPC_PATTERNS)[number];

/** Pieces by weight, or the one piece there is. */
export type Choice = string | Readonly<Record<string, number>>;
type Wardrobe = Readonly<Partial<Record<NpcSlot, Choice>>>;

export interface FaceShape {
  readonly width: number;
  readonly jaw: number;
  readonly chin: number;
  readonly cheeks: number;
  readonly brow: number;
  readonly nose: number;
  readonly noseWidth: number;
  readonly eyes: number;
  readonly mouth: number;
  readonly lips: number;
  readonly ears: number;
  readonly earSpread: number;
  readonly tusks: number;
}

export interface RaceRow {
  /** How much weather and hard use show, 0 to 1. */
  readonly rough?: number;
  /** How much heavier than others their bones are, 0 to 1. */
  readonly heavy?: number;
  readonly wear?: Wardrobe;
  readonly label: string;
  /** What is under the trunk. Left out, it is two legs. */
  readonly form?: BodyForm;
  /** Colours the markings of a shell may have. */
  readonly markings?: readonly string[];
  readonly browShade?: number;
  readonly years: readonly [number, number];
  readonly height: readonly [number, number, number];
  readonly head: number;
  readonly legs: number;
  readonly arms: number;
  readonly hands: number;
  readonly width: number;
  readonly shoulders: number;
  readonly neck: number;
  readonly build: readonly [number, number];
  readonly muscle: readonly [number, number];
  readonly stoop: number;
  readonly crouch: number;
  readonly face: FaceShape;
  readonly skin: readonly string[];
  readonly hair: readonly string[];
  readonly iris: readonly string[];
  readonly styles: Readonly<Record<string, number>>;
  readonly beards: Readonly<Record<string, number>>;
  readonly beardedWomen: number;
}

export interface CultureRow {
  readonly label: string;
  readonly note: string;
  readonly climate: ClimateId;
  readonly ground: string;
  readonly races: Readonly<Partial<Record<RaceId, number>>>;
  readonly dyes: readonly string[];
  readonly trims: readonly string[];
  /** `close`: the second dye is always a neighbour of the first, however rich somebody is. */
  readonly harmony?: string;
  readonly patterns: Readonly<Record<string, number>>;
}

export interface ProfessionRow {
  /** How much weather and hard use show, 0 to 1. */
  readonly rough?: number;
  /** How much heavier than others their bones are, 0 to 1. */
  readonly heavy?: number;
  readonly label: string;
  readonly culture?: CultureId;
  readonly race?: RaceId;
  /** 0 man, 1 woman, for trades of one of them. */
  readonly sex?: number;
  /** Share of a life lived, for trades of the old. */
  readonly age?: number;
  readonly wealth: number;
  readonly build?: number;
  readonly muscle?: number;
  readonly climate?: ClimateId;
  readonly work?: WorkId;
  readonly metal?: string;
  readonly dyes?: readonly string[];
  readonly trims?: readonly string[];
  /** Lives outside the towns: only who asks for them by name gets them. */
  readonly outlaw?: boolean;
  readonly simulator?: readonly string[];
  readonly wear: Wardrobe;
}

export const RACES = racesRaw.races as unknown as Readonly<Record<RaceId, RaceRow>>;
export const CULTURES = wardrobeRaw.cultures as unknown as Readonly<Record<CultureId, CultureRow>>;
export const PROFESSIONS = wardrobeRaw.professions as unknown as Readonly<Record<string, ProfessionRow>>;
export const CLIMATES = wardrobeRaw.climates as unknown as Readonly<Record<ClimateId, Wardrobe>>;

export const RACE_IDS = Object.keys(RACES) as readonly RaceId[];
export const CULTURE_IDS = Object.keys(CULTURES) as readonly CultureId[];
export const PROFESSION_IDS = Object.keys(PROFESSIONS) as readonly string[];
