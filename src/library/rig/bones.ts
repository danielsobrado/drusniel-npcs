import { makeRig, type NpcLevel, type Rig } from './Rig';

export type { NpcLevel } from './Rig';

const FINGERS = ['Thumb', 'Index', 'Middle', 'Ring', 'Pinky'] as const;
const hand = (side: string): string[] => FINGERS.flatMap((finger) => [`${side}Hand${finger}1`, `${side}Hand${finger}2`]);
const arm = (side: string): string[] => [`${side}Shoulder`, `${side}Arm`, `${side}ForeArm`, `${side}ForeArmTwist`, `${side}Hand`];
const leg = (side: string): string[] => [`${side}UpLeg`, `${side}Leg`, `${side}Foot`, `${side}ToeBase`];

/** The skeleton of everybody on two legs: 55 bones, named as Mixamo names them where it has the bone. */
export const NPC_BONES: readonly string[] = [
  'Root', 'Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'Jaw', 'LeftEye', 'RightEye', 'LeftLid', 'RightLid',
  ...arm('Left'), ...arm('Right'), ...hand('Left'), ...hand('Right'), ...leg('Left'), ...leg('Right'),
  'Cape1', 'Cape2', 'Cape3', 'SkirtFront', 'SkirtBack'
];

export function humanParent(name: string): string | null {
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

const MIDDLE = /^(Hips|Spine[12]?|Neck|Head|(Left|Right)(Shoulder|Arm|ForeArm|Hand|UpLeg|Leg|Foot|ToeBase)|Cape1|Skirt(Front|Back))$/u;
const FAR = /^(Hips|Spine[12]?|Neck|Head|(Left|Right)(Arm|ForeArm|Hand|UpLeg|Leg|Foot)|Cape1|Skirt(Front|Back))$/u;

export const HUMANOID: Rig = makeRig(NPC_BONES, humanParent, MIDDLE, FAR);

export const boneIndex = (name: string): number => HUMANOID.index(name);

/** Index of each bone's parent, -1 for the root. A parent always comes before its children. */
export const NPC_PARENTS: readonly number[] = HUMANOID.parents;

/** Bones a level still tells apart: 55, 25 and 21. */
export const LEVEL_BONES: Readonly<Record<NpcLevel, readonly number[]>> = HUMANOID.levels;
