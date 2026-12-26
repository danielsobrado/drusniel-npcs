import { makeRig, type Rig } from '../rig/Rig';

const TAIL = 6;
/** Chains of bones that a creature is put together from. Each names its bones and the one it hangs on. */
const MODULES = {
  spine: [['Root', null], ['Hips', 'Root'], ['Spine', 'Hips'], ['Spine1', 'Spine'], ['Chest', 'Spine1'], ['Neck', 'Chest'], ['Neck1', 'Neck'], ['Head', 'Neck1'], ['Jaw', 'Head'], ['LeftEar', 'Head'], ['RightEar', 'Head']],
  hind: pair((side) => [[`${side}Thigh`, 'Hips'], [`${side}Shin`, `${side}Thigh`], [`${side}Hock`, `${side}Shin`], [`${side}HindPaw`, `${side}Hock`]]),
  front: pair((side) => [[`${side}Scapula`, 'Chest'], [`${side}UpperArm`, `${side}Scapula`], [`${side}ForeArm`, `${side}UpperArm`], [`${side}Carpus`, `${side}ForeArm`], [`${side}FrontPaw`, `${side}Carpus`]]),
  tail: Array.from({ length: TAIL }, (_, i) => [`Tail${i + 1}`, i === 0 ? 'Hips' : `Tail${i}`] as const),
  wings: pair((side) => [[`${side}WingArm`, 'Chest'], [`${side}WingForeArm`, `${side}WingArm`], [`${side}WingHand`, `${side}WingForeArm`], ...[1, 2, 3].flatMap((n): Link[] => [[`${side}Wing${n}a`, `${side}WingHand`], [`${side}Wing${n}b`, `${side}Wing${n}a`]])])
} as const satisfies Readonly<Record<string, readonly Link[]>>;

type Link = readonly [bone: string, parent: string | null];
export type CreatureModule = keyof typeof MODULES;

function pair(links: (side: 'Left' | 'Right') => Link[]): Link[] {
  return [...links('Left'), ...links('Right')];
}

/** Wings fold at the fingers, so these stay in crowds too. */
const MIDDLE = /^(Hips|Spine|Chest|Neck|Head|(Left|Right)(UpperArm|ForeArm|Carpus|Thigh|Shin|Hock|WingArm|WingForeArm|Wing[123]a)|Tail[13])$/u;
const FAR = /^(Hips|Chest|Neck|Head|(Left|Right)(UpperArm|ForeArm|Thigh|Shin|Hock|WingArm|WingForeArm|Wing[13]a)|Tail[13])$/u;

const made = new Map<string, Rig>();

/** The skeleton of a set of modules: 35 bones on four legs, 53 with wings. */
export function creatureRig(modules: readonly CreatureModule[]): Rig {
  const key = modules.join('+');
  let rig = made.get(key);
  if (!rig) {
    const links = modules.flatMap((module): readonly Link[] => MODULES[module]);
    const parents = new Map(links);
    made.set(key, rig = makeRig(links.map(([name]) => name), (name) => parents.get(name) ?? null, MIDDLE, FAR));
  }
  return rig;
}

export const TAIL_BONES = Array.from({ length: TAIL }, (_, i) => `Tail${i + 1}`);
