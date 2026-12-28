import { speech } from '../face/speech';
import type { Footing } from '../motion/contacts';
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
  readonly ground?: Footing;
  readonly speech?: readonly SpeechCue[];
  readonly speaking?: boolean | undefined;
  /** The face they make. */
  readonly mood?: { readonly name: NpcMood; readonly strength?: number | undefined } | undefined;
}

export interface SpeechCue {
  readonly start: number;
  readonly end: number;
  readonly shape: 'closed' | 'open' | 'round' | 'wide' | 'contact';
}

const OPENING = { closed: 0, contact: 0.06, open: 0.92, round: 0.35, wide: 0.22 };

/** A face takes this many seconds from calm to all it can be. */
const FACE = 0.22;

/** Somebody on stage. */
export class NpcObject extends BeingObject<NpcDna, NpcClip, NpcAct> {
  declare public readonly motion: NpcMotion;
  private readonly face: FaceLayer;
  private attentionAge = 0;
  private lastGaze?: readonly [number,number];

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
    if (seconds > 0.25 || seconds < 0) this.act.ground?.contacts?.reset();
    const gaze = this.act.gaze;
    if (gaze && (!this.lastGaze || Math.hypot(gaze[0]-this.lastGaze[0],gaze[1]-this.lastGaze[1]) > 0.45)) this.attentionAge = 0;
    this.lastGaze = gaze;
    this.attentionAge += seconds;
    this.step = Math.max(0,seconds / FACE);
    super.update(seconds);
  }

  public override hold(clip: NpcClip, share: number, clock?: number): void {
    this.act.ground?.contacts?.reset();
    this.attentionAge = 1;
    this.step = 1;
    super.hold(clip, share, clock);
  }

  public get expressionWeights(): ReadonlyMap<NpcMood,number> {
    return this.face.weights;
  }

  private step = 1;

  private express(time: number, phase: number): number | undefined {
    const { name = 'calm', strength = 1 } = this.act.mood ?? {};
    const cue = this.act.speech?.find(c => time >= c.start && time < c.end);
    const talk = this.being.appearance && (this.act.speaking ?? this.act.clip === 'talk');
    const portrait = this.being.appearance?.revision === 3;
    const voice = portrait && talk && !cue ? speech(this.being.appearance!.identity ?? String(this.being.seed),time) : undefined;
    const cycle = talk ? Math.sin(time * 10) : 0;
    const changed = this.face.toward(name, strength, this.step, cue ? Number(cue.shape === 'round') : voice?.round ?? Math.max(0, cycle)*0.46, cue ? Number(cue.shape === 'wide') : voice?.wide ?? Math.max(0,-cycle)*0.42);
    if (this.preview) {
      const weights = this.face.weights;
      this.mesh.userData.npcTension = Math.max(weights.get('angry') ?? 0, weights.get('pained') ?? 0, weights.get('smile') ?? 0);
    }
    this.face.apply(changed,this.motion.closure(time,portrait ? undefined : this.face.weights),this.act.clip,phase);
    return cue ? OPENING[cue.shape] : voice?.open;
  }

  protected override poseAt(time: number, phase: number | undefined): NpcPose {
    const { clip, speed, gaze, speaking } = this.act;
    // The first pose is asked for before there is a face.
    const aperture = this.face ? this.express(time,phase ?? time/this.motion.seconds(clip)) : undefined;
    return this.motion.at({ aperture, ground: this.act.ground, attentionAge: this.attentionAge, clip, time, speed, gaze, speaking, phase, moods: (this.face as FaceLayer | undefined)?.weights });
  }
}
