import * as THREE from 'three/webgpu';
import type { NpcDna } from '../NpcDna';
import type { NpcMesh } from '../NpcMesh';
import type { NpcClip } from '../motion/clips';
import { NpcMotion, mixPoses, type MotionState } from '../motion/NpcMotion';
import type { NpcPose } from '../motion/solve';
import { LEVEL_BONES, NPC_BONES, NPC_PARENTS } from '../rig/bones';
import { buildFrame, restOffsets } from '../rig/Frame';
import { createNpcGeometry } from './geometry';
import { npcLooks, npcMaterial } from './material';

const HIPS = NPC_BONES.indexOf('Hips');

/** How somebody goes on from one frame to the next. */
export interface NpcAct {
  readonly clip: NpcClip;
  readonly speed?: number | undefined;
  readonly gaze?: MotionState['gaze'];
  readonly speaking?: boolean | undefined;
}

export interface NpcObjectOptions {
  readonly castShadow?: boolean;
  readonly receiveShadow?: boolean;
}

/** Somebody on stage: one skinned mesh in one draw call, a skeleton of their own and the way they move. */
export class NpcObject extends THREE.Group {
  public readonly mesh: THREE.SkinnedMesh;
  public readonly motion: NpcMotion;
  public readonly bones: readonly THREE.Bone[];
  private readonly row: number;
  private readonly hipRest: THREE.Vector3;
  private act: NpcAct = { clip: 'idle' };
  private phase: number;
  private time = 0;
  private pose: NpcPose | null = null;
  private from: NpcPose | null = null;
  private fade = 0;
  private fadeFor = 1;

  public constructor(private person: NpcDna, mesh: NpcMesh, { castShadow = true, receiveShadow = true }: NpcObjectOptions = {}) {
    super();
    const dna = person;
    this.name = 'npc';
    const offsets = restOffsets(buildFrame(dna.body).joints);
    this.bones = NPC_BONES.map((name, i) => {
      const bone = new THREE.Bone();
      bone.name = name;
      bone.position.fromArray(offsets, i * 3);
      return bone;
    });
    this.bones.forEach((bone, i) => {
      const parent = NPC_PARENTS[i] as number;
      if (parent >= 0) this.bones[parent]?.add(bone);
    });
    this.hipRest = (this.bones[HIPS] as THREE.Bone).position.clone();
    this.mesh = new THREE.SkinnedMesh(createNpcGeometry(mesh), npcMaterial());
    this.mesh.castShadow = castShadow;
    this.mesh.receiveShadow = receiveShadow;
    this.row = npcLooks().take(dna);
    this.mesh.userData.npcRow = this.row;
    this.mesh.add(this.bones[0] as THREE.Bone);
    this.add(this.mesh);
    this.mesh.updateMatrixWorld(true);
    // A coarser mesh is moved by fewer bones of the same skeleton.
    this.mesh.bind(new THREE.Skeleton(LEVEL_BONES[mesh.level].map((bone) => this.bones[bone] as THREE.Bone)));
    this.motion = new NpcMotion(dna);
    this.phase = dna.manner.phase;
    this.show();
  }

  public get dna(): NpcDna {
    return this.person;
  }

  /** New colours, wear and skin on the same body. The shape stays as it was built. */
  public repaint(dna: NpcDna): void {
    this.person = { ...this.person, palette: dna.palette, cloth: dna.cloth, skin: dna.skin };
    npcLooks().write(this.row, this.person);
  }

  public get doing(): NpcAct {
    return this.act;
  }

  /** Goes over to something else in `seconds`. */
  public play(act: NpcAct, seconds = 0.35): void {
    if (act.clip !== this.act.clip && this.pose) {
      this.from = this.pose;
      this.fade = 0;
      this.fadeFor = Math.max(0.001, seconds);
    }
    this.act = act;
  }

  /** Moves on by so many seconds. */
  public update(seconds: number): void {
    const { clip, speed } = this.act;
    this.time += seconds;
    if (clip === 'walk' || clip === 'run') this.phase += seconds * this.motion.stepRate(clip, speed ?? (clip === 'walk' ? this.motion.pace : this.motion.runPace));
    this.fade += seconds / this.fadeFor;
    this.show();
  }

  /** Stands at one moment of a clip, for pictures: the same share gives the same pose. */
  public hold(clip: NpcClip, share: number): void {
    this.act = { clip };
    this.from = null;
    this.phase = share;
    this.time = share * this.motion.seconds(clip);
    this.apply(this.motion.at({ clip, time: this.time, phase: share }));
  }

  private show(): void {
    const { clip, speed, gaze, speaking } = this.act;
    const going = clip === 'walk' || clip === 'run';
    let pose = this.motion.at({ clip, time: this.time, speed, gaze, speaking, phase: going ? this.phase : undefined });
    if (this.from && this.fade < 1) pose = mixPoses(this.from, pose, this.fade * this.fade * (3 - 2 * this.fade));
    else this.from = null;
    this.apply(pose);
  }

  private apply(pose: NpcPose): void {
    this.pose = pose;
    this.bones.forEach((bone, i) => bone.quaternion.fromArray(pose.turns, i * 4));
    (this.bones[HIPS] as THREE.Bone).position.set(this.hipRest.x + pose.hip[0]!, this.hipRest.y + pose.hip[1]!, this.hipRest.z + pose.hip[2]!);
  }

  public dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.skeleton.dispose();
    npcLooks().release(this.row);
    this.removeFromParent();
  }
}
