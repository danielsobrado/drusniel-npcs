import type * as THREE from 'three/webgpu';
import { usesAnatomy } from '../NpcRecipe';
import { speech, speechAt, VISEME_TABLE, type VisemeId } from '../face/speech';
import type { Footing } from '../motion/contacts';
import type { NpcMood } from '../body/faceField';
import type { AnyNpcClip } from '../motion/clips';
import type { NpcMotion } from '../motion/NpcMotion';
import type { NpcPose } from '../motion/solve';
import type { NpcDna } from '../NpcDna';
import type { NpcMesh } from '../NpcMesh';
import { BeingObject, type Act, type NpcObjectOptions } from './BeingObject';
import { FaceLayer } from './FaceLayer';
import { npcLooks } from './material';

export interface NpcAct extends Act<AnyNpcClip> {
  readonly illumination?:number;
  readonly effort?:number;
  readonly rain?:number;
  readonly exposure?:number;
  readonly focusDistance?:number;
  readonly ground?: Footing;
  readonly speech?: readonly SpeechCue[];
  readonly speaking?: boolean | undefined;
  /** The face they make. */
  readonly mood?: { readonly name: NpcMood; readonly strength?: number | undefined } | undefined;
}

export interface SpeechCue {
  readonly start: number;
  readonly end: number;
  readonly shape: 'closed' | 'open' | 'round' | 'wide' | 'contact' | VisemeId;
}

const OPENING = { closed: 0, contact: 0.06, open: 0.92, round: 0.35, wide: 0.22 };

/** A face takes this many seconds from calm to all it can be. */
const FACE = 0.22;

/** Somebody on stage. */
export class NpcObject extends BeingObject<NpcDna, AnyNpcClip, NpcAct> {
  declare public readonly motion: NpcMotion;
  private readonly face: FaceLayer;
  private attentionAge = 0;
  private velocity=0;
  private acceleration=0;
  private lastGaze?: readonly [number,number];

  private readonly ownMaterial?: THREE.MeshPhysicalNodeMaterial;

  public constructor(dna: NpcDna, mesh: NpcMesh, options?: NpcObjectOptions) {
    super(dna, mesh, options);
    this.name = 'npc';
    let gpuMat: THREE.MeshPhysicalNodeMaterial | undefined;
    if (options?.gpuMorphs && mesh.level === 'near') {
      gpuMat = (this.mesh.material as THREE.MeshPhysicalNodeMaterial).clone();
      this.mesh.material = gpuMat;
      this.ownMaterial = gpuMat;
    }
    this.face = new FaceLayer(dna, mesh, this.mesh.geometry, gpuMat);
    if (this.face.morphState) this.mesh.userData.npcMorphs = this.face.morphState;
  }

  public override dispose(): void {
    this.face.dispose();
    this.ownMaterial?.dispose();
    super.dispose();
  }

  /** New colours, wear and skin on the same body. The shape stays as it was built. */
  public repaint(dna: NpcDna): void {
    this.being = { ...this.being, palette: dna.palette, cloth: dna.cloth, skin: dna.skin };
    npcLooks().write(this.row, this.being);
  }

  public override update(seconds: number): void {
    if (seconds > 0.25 || seconds < 0) this.act.ground?.contacts?.reset();
    if(this.motion.locomotion){
      const speed=this.act.speed??(this.act.clip==='walk'?this.motion.pace:this.act.clip==='run'?this.motion.runPace:0);
      this.acceleration=seconds>0&&seconds<=.1 ? this.acceleration+((speed-this.velocity)/seconds-this.acceleration)*(1-Math.exp(-seconds/.12)) : 0;
      this.velocity=speed;
    }
    const gaze = this.act.gaze;
    if (gaze && (!this.lastGaze || Math.hypot(gaze[0]-this.lastGaze[0],gaze[1]-this.lastGaze[1]) > 0.45)) this.attentionAge = 0;
    this.lastGaze = gaze;
    this.attentionAge += seconds;
    this.step = Math.max(0,seconds / FACE);
    super.update(seconds);
  }

  public override hold(clip: AnyNpcClip, share: number, clock?: number): void {
    this.act.ground?.contacts?.reset();
    this.acceleration=0;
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
    const visemeCue = cue && cue.shape in VISEME_TABLE
      ? speechAt(this.act.speech!.filter((c): c is SpeechCue & { readonly shape: VisemeId } => c.shape in VISEME_TABLE).map(c => ({ start: c.start, end: c.end, viseme: c.shape })), time)
      : undefined;
    const talk = this.being.appearance && (this.act.speaking ?? this.act.clip === 'talk');
    const portrait = usesAnatomy(this.being.appearance?.revision);
    const voice = portrait && talk && !cue ? speech(this.being.appearance!.identity ?? String(this.being.seed),time) : undefined;
    const cycle = talk ? Math.sin(time * 10) : 0;
    const changed = this.face.toward(
      name,
      strength,
      this.step,
      visemeCue ? visemeCue.round : cue ? Number(cue.shape === 'round') : voice?.round ?? Math.max(0, cycle)*0.46,
      visemeCue ? visemeCue.wide : cue ? Number(cue.shape === 'wide') : voice?.wide ?? Math.max(0,-cycle)*0.42
    );
    if (this.preview) {
      const weights = this.face.weights;
      this.mesh.userData.effort=this.act.effort??(this.act.clip==='run'?1:this.act.clip==='walk'?.35:0);
      this.mesh.userData.rain=this.act.rain??0;
      this.mesh.userData.exposure=this.act.exposure??.5;
      const angry = weights.get('angry') ?? 0;
      const pained = weights.get('pained') ?? 0;
      const smile = weights.get('smile') ?? 0;
      const surprised = weights.get('surprised') ?? 0;
      const sad = weights.get('sad') ?? 0;
      // Regional tension: [brow/forehead, eye/crow's-feet, cheek/nasolabial], plus lid closure for sclera AO.
      this.mesh.userData.npcTension = [
        Math.max(angry, pained, surprised * 0.7),
        Math.max(smile * 0.85, pained, angry * 0.4),
        Math.max(smile, pained * 0.6, sad * 0.4)
      ] as const;
      this.mesh.userData.npcBlink = this.motion.closure(time, portrait ? undefined : weights);
    }
    if (!this.motion.locomotion) this.face.apply(changed,this.motion.closure(time,portrait ? undefined : this.face.weights),this.act.clip,phase);
    return visemeCue ? visemeCue.open : cue ? OPENING[cue.shape as keyof typeof OPENING] : voice?.open;
  }

  protected override poseAt(time: number, phase: number | undefined): NpcPose {
    const { clip, speed, gaze, speaking } = this.act;
    // The first pose is asked for before there is a face.
    const aperture = this.face ? this.express(time,phase ?? time/this.motion.seconds(clip)) : undefined;
    const pose = this.motion.at({ acceleration:this.acceleration??0, ...(this.act.focusDistance===undefined?{}:{focusDistance:this.act.focusDistance}), aperture, ground: this.act.ground, attentionAge: this.attentionAge, clip, time, speed, gaze, speaking, phase, moods: (this.face as FaceLayer | undefined)?.weights });
    if (this.face && this.motion.locomotion) {
      const p=phase??time/this.motion.seconds(clip);
      const light=this.act.illumination??.5;
      const pupil=Math.max(.76,Math.min(1.28,1.22-.48*light+.09*(this.face.weights.get('surprised')??0)+.05*(this.face.weights.get('pained')??0)));
      const air=this.motion.seconds(clip)<2.5?null:this.motion.breathPhase(clip,p);
      this.face.respond(pose.turns,air,pupil,this.motion.closure(time,undefined,true),aperture??0,gaze?.[1]??0);
      this.face.apply(false,this.motion.closure(time,undefined),clip,p);
    }
    return pose;
  }
}
