import type { NpcSlot, NpcWear } from '../catalog';

export type WardrobeTag =
  | 'shoulderBulky'
  | 'backStrapGear'
  | 'frontApron'
  | 'leftShield'
  | 'heavyPlate';

interface ExclusionRule {
  readonly a: { readonly slot: NpcSlot; readonly tag: WardrobeTag };
  readonly b: { readonly slot: NpcSlot; readonly tag: WardrobeTag };
  /** Which side yields by default when neither slot is explicitly locked. */
  readonly defaultYield: 'a' | 'b';
}

const PIECE_TAGS: Partial<Record<NpcSlot, Readonly<Record<string, readonly WardrobeTag[]>>>> = {
  top: { plate: ['heavyPlate'] },
  over: {
    mantle: ['shoulderBulky'],
    shawl: ['shoulderBulky'],
    apron: ['frontApron']
  },
  back: {
    backpack: ['backStrapGear'],
    quiver: ['backStrapGear']
  },
  left: {
    shield: ['leftShield']
  }
};

/** Declarative tag-based compatibility graph for wardrobe slots. */
export const WARDROBE_EXCLUSIONS: readonly ExclusionRule[] = [
  // Bulky shoulder collars/mantles conflict with shoulder-strapped packs and quivers.
  { a: { slot: 'over', tag: 'shoulderBulky' }, b: { slot: 'back', tag: 'backStrapGear' }, defaultYield: 'a' },
  // A shield hides and clips with a front apron.
  { a: { slot: 'over', tag: 'frontApron' }, b: { slot: 'left', tag: 'leftShield' }, defaultYield: 'a' },
  // Heavy plate breastplates do not layer cleanly under a cloth apron.
  { a: { slot: 'over', tag: 'frontApron' }, b: { slot: 'top', tag: 'heavyPlate' }, defaultYield: 'a' }
];

export function hasWardrobeTag(wear: NpcWear, slot: NpcSlot, tag: WardrobeTag): boolean {
  return PIECE_TAGS[slot]?.[wear[slot]]?.includes(tag) ?? false;
}

/** Resolves all wardrobe tag exclusions deterministically, respecting explicitly locked slots. */
export function resolveWardrobeConflicts(wear: NpcWear, locks: Partial<NpcWear> = {}): NpcWear {
  const next: { -readonly [Slot in NpcSlot]: NpcWear[Slot] } = { ...wear };
  for (const { a, b, defaultYield } of WARDROBE_EXCLUSIONS) {
    if (!hasWardrobeTag(next, a.slot, a.tag) || !hasWardrobeTag(next, b.slot, b.tag)) continue;
    const lockA = Boolean(locks[a.slot]);
    const lockB = Boolean(locks[b.slot]);
    const drop = lockA && !lockB ? b.slot : lockB && !lockA ? a.slot : defaultYield === 'a' ? a.slot : b.slot;
    (next as Record<NpcSlot, string>)[drop] = 'none';
  }
  return next;
}
