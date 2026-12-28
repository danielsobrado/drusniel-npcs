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
  readonly neck: Pair;
  readonly ear: { readonly size: Pair; readonly point: number; readonly lean: number; readonly flare: number };
  readonly tusk: Pair;
}

export type AnatomyId = keyof typeof rows;
export const ANATOMIES = rows as unknown as Readonly<Record<AnatomyId, Anatomy>>;
