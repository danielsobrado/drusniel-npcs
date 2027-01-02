import { usesAnatomy } from '../NpcRecipe';
import * as THREE from 'three/webgpu';
import { moverOf, skeletonOf, type BeingDna } from '../Being';
import { goes, rateOf, type Mover } from '../motion/Mover';
import { applyInertialOffset, captureInertialOffset, type InertialOffset } from '../motion/inertialize';
import { placeBones } from '../motion/skin';
import type { NpcPose } from '../motion/solve';
import type { SpringChain } from '../motion/springs';
import type { NpcMesh } from '../NpcMesh';
import { restOffsets } from '../rig/Frame';
import type { Rig } from '../rig/Rig';
import { springsOf } from '../springsOf';
import type { Quat, Vec3 } from '../vec';
import { createNpcGeometry } from './geometry';
import { acquirePortrait } from './portraitMaterials';
import { npcLooks, npcMaterial, type MaterialOptions } from './material';
import { createSkirtBinding, updateSkirtCapsules, type SkirtRigBinding } from './skirtDrape';

/** How somebody goes on from one frame to the next. */
export interface Act<Clip extends string = string> {
  readonly clip: Clip;
  readonly speed?: number | undefined;
  /** Where they look, from straight ahead: radians to their left and up. */
  readonly gaze?: readonly [turn: number, rise: number] | undefined;
  /** How far through the clip they are, from 0 to 1, for bodies that keep time with something else. Their own clock counts if left out. */
  readonly phase?: number | undefined;
}

export interface NpcObjectOptions extends MaterialOptions {
  readonly castShadow?: boolean;
  readonly receiveShadow?: boolean;
  /** Whether cloaks and tails swing after the body. They do, unless told not to. */
  readonly springs?: boolean;
  /** Enables zero-CPU-upload GPU DataArrayTexture facial/corrective morphs on hero near meshes. */
  readonly gpuMorphs?: boolean;
}

/** A living body on stage: one skinned mesh in one draw call, a skeleton of its own and the way it moves. */
export class BeingObject<Dna extends BeingDna = BeingDna, Clip extends string = string, Doing extends Act<Clip> = Act<Clip>> extends THREE.Group {
  public readonly mesh: THREE.SkinnedMesh;
  public readonly motion: Mover<Clip>;
  public readonly bones: readonly THREE.Bone[];
  protected act: Doing;
  protected readonly row: number;
  private readonly rig: Rig;
  private readonly joints: readonly Vec3[];
  private readonly springs: readonly SpringChain[];
  private readonly skirt: SkirtRigBinding | null;
  private readonly hipRest: THREE.Vector3;
  private phase: number;
  private get phaseDriven(): boolean {
    return goes(this.act.clip) || !!this.motion.once?.has(this.act.clip) || ('appearance' in this.being && !!this.being.appearance);
  }
  private time = 0;
  private disposed = false;
  protected readonly preview?: ReturnType<typeof acquirePortrait>;
  private pose: NpcPose | null = null;
  private from: NpcPose | null = null;
  private offset: InertialOffset | null = null;
  private fade = 0;
  private fadeFor = 1;

  public constructor(protected being: Dna, mesh: NpcMesh, { castShadow = true, receiveShadow = true, springs = true, ...options }: NpcObjectOptions = {}) {
    super();
    ({ rig: this.rig, joints: this.joints } = skeletonOf(being));
    const { rig } = this;
    const offsets = restOffsets(this.joints, rig);
    this.bones = rig.names.map((name, i) => {
      const bone = new THREE.Bone();
      bone.name = name;
      bone.position.fromArray(offsets, i * 3);
      return bone;
    });
    this.bones.forEach((bone, i) => this.bones[rig.parents[i]!]?.add(bone));
    this.hipRest = this.bones[rig.hips]!.position.clone();
    this.row = npcLooks().take(being);
    if ('appearance' in being && usesAnatomy(being.appearance?.revision) && (mesh.tissue || options.materialMode === 'hybrid' || (options.materialMode === 'reduced' && mesh.level === 'far'))) {
      this.preview = acquirePortrait({...options,tissue:!!mesh.tissue},mesh.level);
    }
    this.mesh = new THREE.SkinnedMesh(createNpcGeometry(mesh), this.preview?.material ?? npcMaterial());
    this.mesh.castShadow = castShadow;
    this.mesh.receiveShadow = receiveShadow;
    this.mesh.userData.npcRow = this.row;
    this.mesh.add(this.bones[0]!);
    this.add(this.mesh);
    this.mesh.updateMatrixWorld(true);
    // A coarser mesh is moved by fewer bones of the same skeleton.
    this.mesh.bind(new THREE.Skeleton(rig.levels[mesh.level].map((bone) => this.bones[bone]!)));
    this.motion = moverOf(being, mesh) as unknown as Mover<Clip>;
    this.springs = springs ? springsOf(being) : [];
    const biped = !('kind' in being) && !being.body.form;
    const wide = 'body' in being ? (being.body.height / 1.75) ** 0.9 * being.body.width : 1;
    let hasSkirt = false;
    if (biped) {
      const fIdx = rig.maps[mesh.level][rig.index('SkirtFront')] ?? -1;
      const bIdx = rig.maps[mesh.level][rig.index('SkirtBack')] ?? -1;
      for (let i = 0; i < mesh.skinIndex.length; i++) {
        const b = mesh.skinIndex[i]!;
        if ((b === fIdx || b === bIdx) && mesh.skinWeight[i]! > 0.01) { hasSkirt = true; break; }
      }
    }
    this.skirt = biped ? createSkirtBinding(rig, mesh.level, wide, hasSkirt) : null;
    if (this.skirt) this.mesh.userData.npcLegCapsules = this.skirt.state;
    this.act = { clip: 'idle' } as Doing;
    this.phase = being.manner.phase;
    this.show(0);
  }

  public get dna(): Dna {
    return this.being;
  }

  public get doing(): Doing {
    return this.act;
  }

  /** Goes over to something else in `seconds`. */
  public play(act: Doing, seconds = 0.35): void {
    if (act.clip !== this.act.clip && this.pose) {
      this.from = this.pose;
      this.offset = null;
      this.fade = 0;
      this.fadeFor = Math.max(0.001, seconds);
    }
    if (act.clip !== this.act.clip && this.motion.once?.has(act.clip)) this.phase = 0;
    this.act = act;
  }

  /** Goes on where another body left off, at once: the same clip at the same phase, and what is left of a change between two. */
  public resume(act: Doing, from: { readonly clip: Clip; readonly phase: number; readonly share: number } | null = null, seconds = 0.3): void {
    this.act = act;
    if (act.phase !== undefined) this.phase = act.phase;
    this.from = from && this.motion.at({ clip: from.clip, time: this.time, phase: from.phase, speed: act.speed });
    this.offset = null;
    this.fade = from?.share ?? 1;
    this.fadeFor = Math.max(0.001, seconds);
    for (const spring of this.springs) spring.reset();
    this.show(0);
  }

  /** Moves on by so many seconds. */
  public update(seconds: number): void {
    const { clip, speed, phase } = this.act;
    if (seconds > 0.25 || seconds < 0) for (const spring of this.springs) spring.reset();
    this.time += seconds;
    if (phase !== undefined) this.phase = phase;
    else if (goes(clip)) this.phase += seconds * rateOf(this.motion as unknown as Mover, clip, speed);
    else if (this.phaseDriven) this.phase += seconds / this.motion.seconds(clip);
    this.fade += seconds / this.fadeFor;
    this.show(seconds);
  }

  /** Stands at one moment of a clip, for pictures: the same share gives the same pose. */
  public hold(clip: Clip, share: number, clock?: number): void {
    this.act = { ...this.act, clip, speed: undefined, gaze: undefined, phase: undefined };
    this.from = null;
    this.offset = null;
    this.phase = share;
    this.time = clock ?? share * this.motion.seconds(clip);
    for (const spring of this.springs) spring.reset();
    this.pose = this.poseAt(this.time, share);
    this.apply(this.pose);
  }

  /** The pose the act asks for. */
  protected poseAt(time: number, phase: number | undefined): NpcPose {
    const { clip, speed, gaze } = this.act;
    return this.motion.at({ clip, time, speed, gaze, phase });
  }

  private show(seconds: number): void {
    let pose = this.poseAt(this.time, this.act.phase !== undefined || this.phaseDriven ? this.phase : undefined);
    if (this.from && this.fade < 1) {
      this.offset ??= captureInertialOffset(this.from, pose);
      pose = applyInertialOffset(pose, this.offset, this.fade);
    } else {
      this.from = null;
      this.offset = null;
    }
    // What swings is not part of the pose a fade starts from: it goes on swinging by itself.
    this.pose = pose;
    this.apply(this.springs.length > 0 ? this.swung(pose, seconds) : pose);
  }

  private swung(pose: NpcPose, seconds: number): NpcPose {
    this.updateWorldMatrix(true, false);
    const [at, turn, size] = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3()];
    this.matrixWorld.decompose(at, turn, size);
    const placed = placeBones(this.joints, pose, this.rig);
    const turns = pose.turns.slice();
    const stand = { at: at.divideScalar(size.x || 1).toArray() as unknown as Vec3, turn: turn.toArray() as unknown as Quat };
    for (const spring of this.springs) spring.swing(turns, placed, stand, seconds);
    return { ...pose, turns };
  }

  private apply(pose: NpcPose): void {
    this.bones.forEach((bone, i) => bone.quaternion.fromArray(pose.turns, i * 4));
    if (pose.jawSlide !== undefined) {
      const jaw = this.rig.index('Jaw');
      this.bones[jaw]!.position.z = this.joints[jaw]![2] - this.joints[this.rig.parents[jaw]!]![2] + pose.jawSlide;
    }
    this.bones[this.rig.hips]!.position.set(this.hipRest.x + pose.hip[0]!, this.hipRest.y + pose.hip[1]!, this.hipRest.z + pose.hip[2]!);
    if (this.skirt) updateSkirtCapsules(this.skirt, this.mesh, this.bones);
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.preview?.release();
    this.mesh.geometry.dispose();
    this.mesh.skeleton.dispose();
    npcLooks().release(this.row);
    this.removeFromParent();
  }
}
