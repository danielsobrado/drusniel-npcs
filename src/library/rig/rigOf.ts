import type { BodyForm } from '../forms';
import { HUMANOID, NPC_BONES, humanParent } from './bones';
import { makeRig, type Rig } from './Rig';
import { WEAVER_LEGS, WEAVER_SEGMENTS } from './weaver';

const UPPER = NPC_BONES.slice(0, NPC_BONES.indexOf('LeftUpLeg'));
const LEG = new RegExp(`^((?:Left|Right)Leg[1-4])(${WEAVER_SEGMENTS.join('|')})$`, 'u');

function weaverParent(name: string): string | null {
  if (name === 'Abdomen') return 'Hips';
  const leg = LEG.exec(name);
  if (!leg) return humanParent(name);
  const before = WEAVER_SEGMENTS[WEAVER_SEGMENTS.indexOf(leg[2] as never) - 1];
  return before ? leg[1] + before : 'Hips';
}

const TRUNK = 'Hips|Spine[12]?|Neck|Head|Abdomen';
/** The upper body of everybody else, whose bones keep their places, on a fore body with an abdomen and eight jointed legs: 67 bones. */
const WEAVER: Rig = makeRig(
  [...UPPER, 'Abdomen', ...WEAVER_LEGS.flatMap((leg) => WEAVER_SEGMENTS.map((segment) => leg + segment))], weaverParent,
  new RegExp(`^(${TRUNK}|(Left|Right)(Shoulder|Arm|ForeArm|Hand|Leg[1-4](Femur|Tibia|Tarsus)))$`, 'u'),
  new RegExp(`^(${TRUNK}|(Left|Right)(Arm|ForeArm|Hand|Leg[1-4](Femur|Tibia|Tarsus)))$`, 'u')
);

/** The skeleton of a form of body. */
export const rigOf = (form?: BodyForm): Rig => (form === 'spider' ? WEAVER : HUMANOID);
