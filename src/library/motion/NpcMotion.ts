import { EyeTiming } from './eyeState';
import { formOf } from '../face/identity';
import { LocomotionProfile, stationary, travel } from './locomotionProfile';
import { eyes } from '../../config/realism.generated.json';
import { usesAnatomy } from '../NpcRecipe';
import { speech } from '../face/speech';
import { SLIDE, WIDEST } from '../face/moves';
import activity from '../../config/activities.generated.json';
import { workingPoint } from './workingPoint';
import art from '../../config/appearance.generated.json';
import { grounded, type Footing } from './contacts';
import { bearingOf, strike } from './performance';
import type { NpcDna } from '../NpcDna';
import { fitGrip } from '../rig/grip';
import { holdOf } from '../rig/hold';
import { buildFrame, type Side } from '../rig/Frame';
import { armClearance } from '../rig/armClearance';
import type { NpcMesh } from '../NpcMesh';
import { clamp, lerp, scale, smooth, sub, type Vec3 } from '../vec';
import type { BodyForm } from '../forms';
import { MOOD_BONES, type NpcMood } from '../body/faceField';
import { ONCE } from './activities';
import { CLIP_SECONDS, FIGHTING, NPC_CLIPS, isMesh2MotionClip, stanceAt, type AnyNpcClip, type NpcClip } from './clips';
import { mesh2MotionDuration, sampleMesh2MotionClip } from './mesh2motion';
import { shareOf, type MoveState, type Mover } from './Mover';
import type { Stance, Turn } from './Stance';
import { STEP, gaitOf, inForm, tailWave } from './forms';
import { jointOf } from '../rig/Frame';
import { weaverAt } from './weaver';
import { weaverLegs, type WeaverLeg } from '../rig/weaver';
import { solve, type Bearing, type NpcPose } from './solve';

const stays = (clip: NpcClip): clip is 'hurt' | 'fall' => ONCE.has(clip);

const HUMAN_LEG = 0.809;
const HUMAN_PACE = 1.28;
const HUMAN_RUN = 3.3;

export interface MotionState extends MoveState<AnyNpcClip> {
  readonly acceleration?: number;
  readonly focusDistance?: number;
  readonly ground?: Footing;
  readonly attentionAge?: number;
  readonly aperture?: number;
  readonly speaking?: boolean | undefined;
  /** Faces they make, each from 0 to 1. Only what bones do of them: the rest is up to `moodShift`. */
  readonly moods?: ReadonlyMap<NpcMood, number> | undefined;
}

/** How one body moves. Knows nothing of time but what it is told, so any moment can be asked for in any order. */
export class NpcMotion implements Mover<AnyNpcClip> {
  private readonly eyes?:EyeTiming;
  private readonly eyeX:number=0;
  public readonly locomotion?: LocomotionProfile;
  private readonly offsets = new Map<NpcClip,{ neutral:Stance; mean:number; width:number; lean:number }>();
  public readonly clips = NPC_CLIPS;
  public readonly once = ONCE;
  /** Metres a second they walk by themselves: as pendulums of their legs do, by the root of its length. */
  public readonly pace: number;
  public readonly runPace: number;
  private readonly frame;
  private readonly legLength: number;
  private readonly form: BodyForm;
  private readonly tail?: Vec3;
  private readonly legs?: readonly WeaverLeg[];
  private readonly hipX: number;
  private readonly berth: number;
  private readonly grips;
  private readonly holds;
  private readonly held: Readonly<Record<Side, boolean>>;

  public constructor(private readonly dna: NpcDna, mesh?: NpcMesh) {
    const frame = this.frame = buildFrame(dna.body);
    const { energy, crouch } = dna.manner;
    this.legLength = frame.legLength;
    this.form = dna.body.form ?? 'legs';
    if (this.form === 'coil') this.tail = scale(sub(jointOf(frame, 'LeftLeg'), jointOf(frame, 'LeftUpLeg')), 1 / frame.legLength);
    if (this.form === 'spider') this.legs = weaverLegs(frame.height, frame.hipY);
    this.hipX = frame.hipX / frame.legLength;
    const swiftness = Math.sqrt(frame.legLength / HUMAN_LEG) * energy * (1 - crouch * 0.4);
    this.pace = HUMAN_PACE * swiftness;
    this.runPace = HUMAN_RUN * swiftness;
    // Legs that are measured one by one are two; the others keep the plain gait.
    if (dna.appearance?.revision===4 && !dna.body.form) {
      this.eyes=new EyeTiming(dna.appearance.identity!);
      this.eyeX=formOf(dna)!.globe[0]*frame.headHeight;
      this.locomotion=new LocomotionProfile(dna,frame.legLength);
      this.pace=this.locomotion.speeds.walk;
      this.runPace=this.locomotion.speeds.run;
    }
    const { build, belly, muscle } = dna.body;
    const skirted = dna.wear.top === 'robe' || dna.wear.top === 'dress' ? 0.07 : dna.wear.top === 'tunic' || dna.wear.top === 'mail' ? 0.035 : 0;
    const heuristicBerth = clamp(0.045 + Math.max(0, build) * 0.12 + belly * 0.05 + muscle * 0.05 + (dna.body.width - 1) * 0.14 + skirted + (dna.wear.top === 'plate' ? 0.06 : 0), 0, 0.4);
    this.berth = mesh && !dna.body.form ? Math.max(heuristicBerth, armClearance(mesh, frame)) : heuristicBerth;
    this.grips = { Left: fitGrip(frame,dna,'Left'), Right: fitGrip(frame,dna,'Right') };
    this.holds = { Left: holdOf(dna.wear.left), Right: holdOf(dna.wear.right) };
    this.held = { Left: dna.wear.left !== 'none', Right: dna.wear.right !== 'none' };
  }

  /** How long a step is against the natural one at a speed. */
  private stride(clip: 'walk' | 'run', speed: number): number {
    const natural = clip === 'walk' ? this.pace : this.runPace;
    return clamp(Math.sqrt(speed / natural), 0.3, 1.18) * (1 - this.dna.manner.crouch * 0.35) * STEP[this.form];
  }

  /** Rounds of a walk or a run a second at a speed: just so many that a foot on the ground stays where it is. */
  public stepRate(clip: 'walk' | 'run', speed: number): number {
    if (this.locomotion) return this.locomotion.sample(clip,speed).rate;
    const gait = gaitOf(clip, this.form);
    return (speed * gait.stance) / (2 * gait.reach * this.stride(clip, speed) * this.legLength);
  }

  public seconds(clip: AnyNpcClip): number {
    if (isMesh2MotionClip(clip)) return mesh2MotionDuration(clip) / (this.dna.manner.energy * (this.dna.appearance?.cadence ?? 1));
    return clip === 'walk' || clip === 'run' ? 1 / this.stepRate(clip, clip === 'walk' ? this.pace : this.runPace) : CLIP_SECONDS[clip] / (this.dna.manner.energy * (this.dna.appearance?.cadence ?? 1));
  }

  private action(clip:Exclude<NpcClip,'walk'|'run'|'hurt'|'fall'>,base:Stance):Stance {
    let offset=this.offsets.get(clip);
    if (!offset) {
      const samples=Array.from({length:128},(_,i)=>stanceAt(clip,i/128,{stride:1,held:this.held,strike:clip==='hammer'?strike(i/128):undefined}));
      const mean=samples.reduce((sum,s)=>sum+s.hip[0],0)/samples.length;
      const lean=samples.reduce((sum,s)=>sum+s.chest[0],0)/samples.length;
      const width=Math.max(...samples.map(s=>Math.abs(s.hip[0]-mean)));
      offset={neutral:samples[0]!,mean,width,lean};
      this.offsets.set(clip,offset);
    }
    return stationary(clip,base,offset.neutral,offset.mean,offset.width,offset.lean);
  }

  public at({ periodic=false, acceleration=0, focusDistance=eyes.fixation, clip, time, phase, speed, gaze = [0, 0], speaking, moods, aperture, ground, attentionAge = 1 }: MotionState): NpcPose {
    if (isMesh2MotionClip(clip)) {
      const dur = mesh2MotionDuration(clip);
      const t = phase !== undefined ? phase * dur : time * this.dna.manner.energy * (this.dna.appearance?.cadence ?? 1);
      return sampleMesh2MotionClip(clip, t, this.legLength);
    }
    const { manner, seed } = this.dna;
    const going = clip === 'walk' || clip === 'run';
    const stride = going ? this.stride(clip, speed ?? (clip === 'walk' ? this.pace : this.runPace)) : 1;
    const gait=going ? this.locomotion?.sample(clip,speed) : undefined;
    const cycle = phase ?? (gait ? time*gait.rate : time / this.seconds(clip)) + (FIGHTING.has(clip) ? 0 : manner.phase);
    const p = this.once.has(clip) || this.dna.appearance ? shareOf(this,clip,cycle) : cycle;
    const detailed = this.dna.appearance;
    const action = gait ? travel(gait,p,this.held,acceleration) : stanceAt(clip, p, { stride, held: this.held, strike: detailed && clip === 'hammer' ? strike(p) : undefined });
    const breathing = this.locomotion ? this.respire(action,clip,p,going) : this.breathe(action, time + seed * 60, going ? 1.5 : 1);
    const working = clip === 'chop' || clip === 'dig';
    const styled = gait ? action : bearingOf(working || (detailed && clip === 'hammer') ? action : breathing, this.dna, clip, p);
    const stance=this.locomotion && !going && !stays(clip) ? this.action(clip,styled) : styled;
    const aside = detailed && clip === 'talk' ? art.motion.glance * Math.sin(seed*48) * smooth(0.68,0.76,p)*smooth(0.92,0.82,p) : 0;
    const attention = working ? 0 : detailed && clip === 'hammer' ? smooth(0,0.75,strike(p)) : 1;
    const head = detailed ? attention*smooth(art.motion.headDelay,0.34,attentionAge) : 1;
    const shoulders = detailed ? attention*smooth(art.motion.shoulderDelay,0.52,attentionAge) : 1;
    const [turn, rise] = [clamp(gaze[0]+aside, -1.25, 1.25), clamp(gaze[1], -0.6, 0.6)];
    // Eyes go first and take a third of the way, the head the rest.
    const nod = detailed && clip === 'idle' && (turn || rise)
      ? 0.048*smooth(0.52,0.64,p)*smooth(0.79,0.64,p)*head : 0;
    const portrait = usesAnatomy(detailed?.revision);
    if (portrait && aperture === undefined && (speaking ?? clip === 'talk')) {
      aperture = speech(detailed.identity ?? String(seed),time).open;
    }
    const looking: Stance = {
      ...stance,
      head: [stance.head[0] + nod - rise * 0.62 * head, stance.head[1] * (turn === 0 ? 1 : 1-0.7*head) + turn * 0.7 * head, stance.head[2]],
      chest: [stance.chest[0], stance.chest[1] + turn * 0.12 * shoulders, stance.chest[2]],
      jaw: aperture ?? Math.max(byMoods(moods, 'jaw'), speaking === false ? 0 : speaking ? Math.max(0, Math.sin(time * 17) * 0.6 + Math.sin(time * 11.3) * 0.5) : stance.jaw ?? 0)
    };
    const supported = ground && clip !== 'fall' ? grounded(looking,this.frame,clip,p,ground,this.locomotion?(gait?.stance??1):undefined) : looking;
    const tail = this.tail && { root: this.tail, wave: tailWave(this.once.has(clip) ? 0 : p, going) };
    const weaver = this.legs && weaverAt(this.legs, jointOf(this.frame, 'Hips'), {
      clip, phase: p, legLength: this.legLength, ground, fallen: Math.min(1, (supported.over ?? 0) / (Math.PI / 2)),
      going: going ? { gait: gaitOf(clip, this.form), reach: gaitOf(clip, this.form).reach * stride * this.legLength } : undefined
    });
    const live = this.bearing([-rise*0.38*attention,turn*0.3*attention,0],time+seed*97,Math.max(byMoods(moods,'lids'),clip === 'fall' ? smooth(0.4,0.7,p) : 0),focusDistance);
    const bearing: Bearing = periodic && this.locomotion ? {...live,eyes:[0,0,0] as Turn,lids:clip === 'fall' ? live.lids : 0} : live;
    const arc = portrait ? WIDEST : undefined;
    let pose = solve(inForm(supported,this.form),{...bearing,tail,weaver},arc);
    if (working && this.dna.wear.right === (clip==='dig' ? 'fork' : 'axe')) {
      const {soil,penetration,stumpShare} = activity.contact;
      const y = workingPoint(this.frame,this.dna.body.hands,clip,pose)[1];
      const target = clip==='dig' ? soil-penetration : this.frame.height*stumpShare;
      const weight = smooth(0.25,0.5,p)*smooth(0.85,0.5,p);
      const clearance = clip==='dig' ? penetration*2 : 0;
      const lift = Math.max(target+clearance*(1-weight)-y,(target-y)*weight)/this.frame.armLength;
      if (lift) pose = solve(inForm({...supported,arms:{...supported.arms,Right:{...supported.arms.Right,lift}}},this.form),{...bearing,tail,weaver},arc);
    }
    return portrait ? { ...pose, jawSlide: SLIDE * (supported.jaw ?? 0) * this.frame.headHeight } : pose;
  }

  public closure(time: number, moods: MotionState['moods'],right=false): number {
    if (this.eyes) return 1-(1-this.eyes.closure(time,right))*(1-clamp(byMoods(moods,'lids')));
    return clamp(Math.max(blink(time + this.dna.seed * 97), byMoods(moods, 'lids')));
  }

  private bearing(look: Turn, time: number, lids: number, distance:number): Bearing {
    const { stoop, crouch } = this.dna.manner;
    const focus = this.locomotion ? Math.atan2(this.eyeX,clamp(Number.isFinite(distance)?distance:eyes.fixation,0.55,20)) : 0;
    return { form:this.dna.body.form, socketY:this.locomotion ? -.06*this.frame.torso/this.legLength : 0, focus, realistic:!!this.locomotion, grips:this.grips, holds:this.holds, stoop, crouch, berth: this.berth, legLength: this.legLength, hipX: this.hipX, eyes: this.glance(look, time), lids: clamp(Math.max(this.eyes?.closure(time-97*this.dna.seed)??blink(time), lids)) };
  }

  /** Eyes are never still: they jump to another point now and then. */
  private glance(look: Turn, time: number): Turn {
    if (this.eyes) return this.eyes.direction(look,time-97*this.dna.seed);
    const beat = Math.floor(time / 1.7);
    const jump = (k: number): number => ((Math.sin(beat * 12.9898 * k + this.dna.seed * 78.2) * 43758.5453) % 1) * 0.09;
    return [look[0] + jump(1.7) * 0.5, look[1] + jump(1), 0];
  }

  public breathPhase(clip:AnyNpcClip,p:number):number {
    const seconds=this.seconds(clip);
    if(seconds<2.5) return 0;
    return p*Math.PI*2*Math.max(1,Math.round(seconds*(0.19+0.04*this.dna.seed+0.16*Number(clip!=='idle'))));
  }

  private respire(stance:Stance,clip:NpcClip,p:number,going:boolean):Stance {
    if (going) return stance;
    const seconds=this.seconds(clip);
    if (seconds<2.5) return stance;
    const air=Math.sin(this.breathPhase(clip,p));
    return {...stance,chest:[stance.chest[0]-air*Math.PI/180,stance.chest[1],stance.chest[2]]};
  }

  private breathe(stance: Stance, time: number, effort: number): Stance {
    const breath = Math.sin(time * 1.45 * effort) * effort;
    return { ...stance, chest: [stance.chest[0] - breath * 0.012, stance.chest[1], stance.chest[2]], head: [stance.head[0] + breath * 0.004, stance.head[1], stance.head[2]] };
  }
}

const byMoods = (moods: MotionState['moods'], bone: 'jaw' | 'lids'): number => [...(moods ?? [])].reduce((sum, [mood, strength]) => bone === 'jaw' ? Math.max(sum, MOOD_BONES[mood][bone] * strength) : sum + MOOD_BONES[mood][bone] * strength, 0);

/** Shut for an instant every few seconds, now and then twice. */
function blink(time: number): number {
  const beat = Math.floor(time / 3.7);
  const at = time - beat * 3.7 - 1 - 1.6 * Math.abs(Math.sin(beat * 7.3));
  const once = (t: number): number => (t < 0 || t > 0.2 ? 0 : smooth(0, 0.07, t) * smooth(0.2, 0.09, t));
  return Math.max(once(at), beat % 4 === 0 ? once(at - 0.26) : 0);
}

/** Part of the way from one pose to another. */
export function mixPoses(a: NpcPose, b: NpcPose, t: number): NpcPose {
  const turns = new Float32Array(a.turns.length);
  for (let i = 0; i < turns.length; i += 4) {
    let side = 0;
    for (let k = 0; k < 4; k += 1) side += a.turns[i + k]! * b.turns[i + k]!;
    let sum = 0;
    for (let k = 0; k < 4; k += 1) {
      turns[i + k] = lerp(a.turns[i + k]!, side < 0 ? -b.turns[i + k]! : b.turns[i + k]!, t);
      sum += turns[i + k]! ** 2;
    }
    for (let k = 0; k < 4; k += 1) turns[i + k]! /= Math.sqrt(sum) || 1;
  }
  const pose = { turns, hip: a.hip.map((value, k) => lerp(value, b.hip[k]!, t)) };
  return a.jawSlide === undefined && b.jawSlide === undefined ? pose :
    { ...pose, jawSlide: lerp(a.jawSlide ?? 0,b.jawSlide ?? 0,t) };
}
