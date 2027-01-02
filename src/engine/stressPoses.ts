import * as THREE from 'three/webgpu';
import type { Stress } from '../app/Project';
import type { NpcObject } from '../library/three/index';
import { NPC_BONES, boneIndex } from '../library/rig/bones';
import { curlFingers } from '../library/motion/solve';
import { strainOf, skeletonOf, type NpcMesh, type Strain } from '../library/index';

/** Degrees about x, y and z from the pose at rest, in which arms stand off by 38°. */
type Turns = Readonly<Record<string, readonly [number, number, number]>>;

const POSES: Readonly<Record<Exclude<Stress, 'none'>, Turns>> = {
  reach: { LeftArm: [0, 0, 122], RightArm: [0, 0, -122], LeftForeArm: [0, 0, 12], RightForeArm: [0, 0, -12], Head: [-14, 0, 0], Spine1: [-5, 0, 0] },
  crouch: { LeftUpLeg: [-98, 14, 0], RightUpLeg: [-98, -14, 0], LeftLeg: [116, 0, 0], RightLeg: [116, 0, 0], LeftFoot: [-24, 0, 0], RightFoot: [-24, 0, 0], Spine: [16, 0, 0], Spine1: [12, 0, 0], LeftArm: [-58, 0, -24], RightArm: [-58, 0, 24], LeftForeArm: [-50, 0, 0], RightForeArm: [-50, 0, 0], Head: [-18, 0, 0] },
  bow: { Spine: [32, 0, 0], Spine1: [28, 0, 0], Spine2: [18, 0, 0], Neck: [10, 0, 0], LeftArm: [-70, 0, -30], RightArm: [-70, 0, 30] },
  stride: { LeftUpLeg: [-62, 0, 0], LeftLeg: [70, 0, 0], RightUpLeg: [34, 0, 0], RightLeg: [38, 0, 0], RightFoot: [26, 0, 0], LeftArm: [52, 0, -22], RightArm: [-56, 0, 22], LeftForeArm: [-88, 0, 0], RightForeArm: [-88, 0, 0], Spine: [9, 0, 0] },
  twist: { Spine: [0, 16, 0], Spine1: [0, 18, 0], Spine2: [0, 16, 0], Head: [0, 42, 0], LeftArm: [-84, 0, -52], RightArm: [18, 0, 26], LeftForeArm: [0, 0, 0], RightForeArm: [-104, 0, 0] },
  look: { Neck: [0, 26, 0], Head: [-12, 34, 10] },
  // Fingers close about their own axes: see `closeHands`.
  fists: { LeftArm: [-66, 0, -20], RightArm: [-66, 0, 20], LeftForeArm: [-72, 0, 0], RightForeArm: [-72, 0, 0] }
};

const spare = new Float32Array(NPC_BONES.length * 4);

/** Fingers as the movements close them, all the way. */
function closeHands(npc: NpcObject): void {
  curlFingers(spare, 1);
  NPC_BONES.forEach((name, bone) => {
    if (/Hand(Thumb|Index|Middle|Ring|Pinky)[12]$/u.test(name)) npc.bones[bone]?.quaternion.fromArray(spare, bone * 4);
  });
}

const euler = new THREE.Euler();
const foot = new THREE.Vector3();

/** A bone by name, or none where this body has no such limb. */
const boneOf = (npc: NpcObject, name: string): THREE.Bone | undefined => npc.bones.find((bone) => bone.name === name);

const turnX = (npc: NpcObject, bone: string, degrees: number): void => void boneOf(npc, bone)?.quaternion.setFromEuler(euler.set(THREE.MathUtils.degToRad(degrees), 0, 0));

/** Puts somebody into a pose that joints and cloth find hard, with the lower foot on the ground. */
export function strain(npc: NpcObject, stress: Stress): void {
  if (stress === 'none') return;
  for (const [name, turns] of Object.entries(POSES[stress])) {
    const [x, y, z] = turns.map(THREE.MathUtils.degToRad) as [number, number, number];
    boneOf(npc, name)?.quaternion.setFromEuler(euler.set(x, y, z));
  }
  if (stress === 'fists') closeHands(npc);
  // Skirts and cloaks go with the legs and the back as they do in a movement.
  const pose = POSES[stress];
  const legs = [pose.LeftUpLeg?.[0] ?? 0, pose.RightUpLeg?.[0] ?? 0];
  const back = ['Spine', 'Spine1', 'Spine2'].reduce((sum, name) => sum + (pose[name]?.[0] ?? 0), 0);
  turnX(npc, 'SkirtFront', Math.min(0, ...legs) * 0.92);
  turnX(npc, 'SkirtBack', Math.max(0, ...legs) * 0.8);
  turnX(npc, 'Cape1', -back * 0.6);
  npc.updateMatrixWorld(true);
  // Eight legs stay where the movement put them.
  if (npc.dna.body.form === 'spider') return;
  const low = Math.min(...['LeftFoot', 'RightFoot', 'LeftToeBase', 'RightToeBase'].map((name) => {
    const bone = npc.bones[boneIndex(name)] as THREE.Bone;
    return foot.setFromMatrixPosition(bone.matrixWorld).y - npc.position.y - (name.endsWith('Base') ? 0.02 : 0.07) * npc.dna.body.height * 0.6;
  }));
  (npc.bones[boneIndex('Hips')] as THREE.Bone).position.y -= low;
}

/** How badly the pose somebody is in pulls their surface about. */
export function strainNow(npc: NpcObject, mesh: NpcMesh): Strain {
  const { rig, joints } = skeletonOf(npc.dna);
  const turns = new Float32Array(npc.bones.flatMap((bone) => bone.quaternion.toArray()));
  // Where the hips are makes no difference to how far anything is stretched.
  return strainOf(mesh, joints, rig, { turns, hip: new Float32Array(3) });
}
