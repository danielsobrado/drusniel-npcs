const FINGERS = ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'] as const;
const hand = (side: string): string[] => FINGERS.flatMap((finger) => [`${side}Hand${finger}1`, `${side}Hand${finger}2`]);
const arm = (side: string): string[] => [`${side}Shoulder`, `${side}Arm`, `${side}ForeArm`, `${side}ForeArmTwist`, `${side}Hand`];
const leg = (side: string): string[] => [`${side}UpLeg`, `${side}Leg`, `${side}Foot`, `${side}ToeBase`];

/** The one skeleton of every race: 55 bones, named as Mixamo names them where it has the bone. */
export const NPC_BONES: readonly string[] = [
  'Root', 'Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'Jaw', 'LeftEye', 'RightEye', 'LeftLid', 'RightLid',
  ...arm('Left'), ...arm('Right'), ...hand('Left'), ...hand('Right'), ...leg('Left'), ...leg('Right'),
  'Cape1', 'Cape2', 'Cape3', 'SkirtFront', 'SkirtBack'
];

const INDEX = new Map(NPC_BONES.map((name, index) => [name, index]));

export function boneIndex(name: string): number {
  const index = INDEX.get(name);
  if (index === undefined) throw new Error(`Unknown bone: ${name}.`);
  return index;
}

function parentOf(name: string): string | null {
  const side = name.startsWith('Left') ? 'Left' : name.startsWith('Right') ? 'Right' : '';
  const rest = name.slice(side.length);
  const finger = /^Hand(Thumb|Index|Middle|Ring|Pinky)([12])$/u.exec(rest);
  if (finger) return finger[2] === '1' ? `${side}Hand` : `${side}Hand${finger[1]}1`;
  switch (rest) {
    case 'Root': return null;
    case 'Hips': return 'Root';
    case 'Spine': case 'SkirtFront': case 'SkirtBack': return 'Hips';
    case 'Spine1': return 'Spine';
    case 'Spine2': return 'Spine1';
    case 'Neck': case 'Cape1': return 'Spine2';
    case 'Head': return 'Neck';
    case 'Jaw': case 'Eye': case 'Lid': return 'Head';
    case 'Cape2': return 'Cape1';
    case 'Cape3': return 'Cape2';
    case 'Shoulder': return 'Spine2';
    case 'Arm': return `${side}Shoulder`;
    case 'ForeArm': return `${side}Arm`;
    case 'ForeArmTwist': case 'Hand': return `${side}ForeArm`;
    case 'UpLeg': return 'Hips';
    case 'Leg': return `${side}UpLeg`;
    case 'Foot': return `${side}Leg`;
    case 'ToeBase': return `${side}Foot`;
    default: throw new Error(`Bone without a parent: ${name}.`);
  }
}

/** Index of each bone's parent, -1 for the root. A parent always comes before its children. */
export const NPC_PARENTS: readonly number[] = NPC_BONES.map((name) => {
  const parent = parentOf(name);
  return parent === null ? -1 : boneIndex(parent);
});

export type NpcLevel = 'near' | 'middle' | 'far';

const MIDDLE = /^(Hips|Spine[12]?|Neck|Head|(Left|Right)(Shoulder|Arm|ForeArm|Hand|UpLeg|Leg|Foot|ToeBase)|Cape1|Skirt(Front|Back))$/u;
const FAR = /^(Hips|Spine[12]?|Neck|Head|(Left|Right)(Arm|ForeArm|UpLeg|Leg|Foot)|Cape1|Skirt(Front|Back))$/u;

/** Bones a level still tells apart: 55, 25 and 19. */
export const LEVEL_BONES: Readonly<Record<NpcLevel, readonly number[]>> = {
  near: NPC_BONES.map((_, index) => index),
  middle: NPC_BONES.flatMap((name, index) => (MIDDLE.test(name) ? [index] : [])),
  far: NPC_BONES.flatMap((name, index) => (FAR.test(name) ? [index] : []))
};

/** For each of the 55 bones, the place in `LEVEL_BONES[level]` of the bone that moves its vertices. */
export const LEVEL_MAP: Readonly<Record<NpcLevel, readonly number[]>> = Object.fromEntries(
  Object.entries(LEVEL_BONES).map(([level, kept]) => [level, NPC_BONES.map((_, bone) => {
    let at = bone;
    while (at >= 0 && !kept.includes(at)) at = NPC_PARENTS[at] as number;
    return Math.max(0, kept.indexOf(at));
  })])
) as unknown as Readonly<Record<NpcLevel, readonly number[]>>;
