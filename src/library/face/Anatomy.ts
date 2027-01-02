import type { RaceId } from '../catalog';
import rows from '../../config/anatomy.generated.json';

type Pair = readonly [number, number];
type Triple = readonly [number, number, number];

/** A head in numbers: what each of them is stands in config/anatomy.yaml. */
export interface Anatomy {
  readonly skull: { readonly size: Triple; readonly at: Pair; readonly flat: number };
  readonly cheek: { readonly at: Triple; readonly thick: number; readonly hollow: number };
  readonly brow: { readonly y: number; readonly z: number; readonly thick: number; readonly drop: number };
  readonly eye: { readonly at: Triple; readonly radius: number; readonly long: number; readonly open: number; readonly tilt: number };
  readonly nose: { readonly root: Pair; readonly tip: Pair; readonly hump: number; readonly bridge: number; readonly ball: number; readonly wing: Pair };
  readonly mouth: { readonly at: Pair; readonly half: number; readonly upper: number; readonly lower: number; readonly bite: number; readonly muzzle: number };
  readonly jaw: { readonly corner: Triple; readonly thick: number; readonly chin: Triple; readonly big: number };
  readonly neck: Triple;
  readonly ear: { readonly size: Pair; readonly point: number; readonly lean: number; readonly flare: number };
  readonly tusk: Pair;
  readonly teeth: { readonly size: number; readonly sharp: number; readonly crooked: number };
  /** -1 gaunt to 1 heavy, and 0 smooth to 1 old. Races have none; people do. */
  readonly soft: { readonly fat: number; readonly sag: number };
  /** How far the soft parts of one side lie from their mirror image, in heads. */
  readonly uneven: { readonly mouth: number; readonly nose: number; readonly brow: number; readonly jaw: number };
}

/** How far the upper and the lower lid stand open at rest, against `eye.open`. */
export const LIDS = [0.92, 0.96] as const;

export type AnatomyId = RaceId;
export const ANATOMY_IDS = Object.keys(rows) as readonly AnatomyId[];
export const ANATOMIES = Object.fromEntries(Object.entries(rows).map(([id, row]) => [id, { ...row, soft: { fat: 0, sag: 0 }, uneven: { mouth: 0, nose: 0, brow: 0, jaw: 0 } }])) as unknown as Readonly<Record<AnatomyId, Anatomy>>;
