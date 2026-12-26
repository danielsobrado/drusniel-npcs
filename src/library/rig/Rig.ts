export type NpcLevel = 'near' | 'middle' | 'far';

type PerLevel<T> = Readonly<Record<NpcLevel, T>>;

/** A skeleton as a list: any body that is built, moved and drawn in a crowd has one. */
export interface Rig {
  readonly names: readonly string[];
  /** Index of each bone's parent, -1 for the root. A parent always comes before its children. */
  readonly parents: readonly number[];
  readonly hips: number;
  /** Bones a level still tells apart. */
  readonly levels: PerLevel<readonly number[]>;
  /** For every bone, the place in `levels[level]` of the bone that moves its vertices: itself or its nearest ancestor that is left. */
  readonly maps: PerLevel<readonly number[]>;
  index(name: string): number;
}

/** Puts a skeleton together from names and who hangs on whom. `middle` and `far` say which bones those levels keep. */
export function makeRig(names: readonly string[], parentOf: (name: string) => string | null, middle: RegExp, far: RegExp): Rig {
  const places = new Map(names.map((name, i) => [name, i]));
  const index = (name: string): number => {
    const at = places.get(name);
    if (at === undefined) throw new Error(`Unknown bone: ${name}.`);
    return at;
  };
  const parents = names.map((name) => {
    const parent = parentOf(name);
    return parent === null ? -1 : index(parent);
  });
  const kept = (pattern: RegExp): number[] => names.flatMap((name, i) => (pattern.test(name) ? [i] : []));
  const levels: PerLevel<readonly number[]> = { near: names.map((_, i) => i), middle: kept(middle), far: kept(far) };
  const mapOf = (list: readonly number[]): number[] => names.map((_, bone) => {
    let at = bone;
    while (at >= 0 && !list.includes(at)) at = parents[at]!;
    return Math.max(0, list.indexOf(at));
  });
  return { names, parents, hips: index('Hips'), levels, maps: { near: mapOf(levels.near), middle: mapOf(levels.middle), far: mapOf(levels.far) }, index };
}
