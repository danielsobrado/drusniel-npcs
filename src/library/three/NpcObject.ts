import type { NpcMood } from '../body/faceField';
import type { NpcClip } from '../motion/clips';
import type { NpcMotion } from '../motion/NpcMotion';
import type { NpcPose } from '../motion/solve';
import type { NpcDna } from '../NpcDna';
import type { NpcMesh } from '../NpcMesh';
import { BeingObject, type Act, type NpcObjectOptions } from './BeingObject';
import { FaceLayer } from './FaceLayer';
import { npcLooks } from './material';

export interface NpcAct extends Act<NpcClip> {
  readonly speaking?: boolean | undefined;
  /** The face they make. */
  readonly mood?: { readonly name: NpcMood; readonly strength?: number | undefined } | undefined;
}

/** A face takes this many seconds from calm to all it can be. */
const FACE = 0.22;

/** Somebody on stage. */
export class NpcObject extends BeingObject<NpcDna, NpcClip, NpcAct> {
  declare public readonly motion: NpcMotion;
  private readonly face: FaceLayer;

  public constructor(dna: NpcDna, mesh: NpcMesh, options?: NpcObjectOptions) {
    super(dna, mesh, options);
    this.name = 'npc';
    this.face = new FaceLayer(dna, mesh, this.mesh.geometry);
  }

  /** New colours, wear and skin on the same body. The shape stays as it was built. */
  public repaint(dna: NpcDna): void {
    this.being = { ...this.being, palette: dna.palette, cloth: dna.cloth, skin: dna.skin };
    npcLooks().write(this.row, this.being);
  }

  public override update(seconds: number): void {
    this.express(seconds / FACE);
    super.update(seconds);
  }

  public override hold(clip: NpcClip, share: number): void {
    this.express(1);
    super.hold(clip, share);
  }

  private express(step: number): void {
    const { name = 'calm', strength = 1 } = this.act.mood ?? {};
    this.face.toward(name, strength, step);
  }

  protected override poseAt(time: number, phase: number | undefined): NpcPose {
    const { clip, speed, gaze, speaking } = this.act;
    // The first pose is asked for before there is a face.
    return this.motion.at({ clip, time, speed, gaze, speaking, phase, moods: (this.face as FaceLayer | undefined)?.weights });
  }
}
