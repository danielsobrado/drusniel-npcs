import type { BeingClip } from '../Being';
import { BAKED_FRAMES, bakedRow } from '../motion/bakeMotion';
import { rateOf, shareOf, type Mover } from '../motion/Mover';

/** Seconds from one clip to the next. */
export const CROWD_FADE = 0.3;

/** How somebody was last drawn, from fine to coarse. */
export type CrowdTier = 'middle' | 'far' | 'flat';

/** What somebody is in the middle of, for whoever goes on from there. */
export interface CrowdMoment {
  readonly clip: BeingClip;
  readonly phase: number;
  readonly speed: number | undefined;
  /** What they are still coming from, and how far they have got: from 0 to 1. */
  readonly from: { readonly clip: BeingClip; readonly phase: number; readonly share: number } | null;
}

/** Somebody in a crowd. Move them by writing to their fields; `play` changes what they do. */
export class CrowdPerson {
  public x = 0;
  public y = 0;
  public z = 0;
  public yaw = 0;
  /** Metres a second while they walk or run. */
  public speed: number | undefined;
  /** Not drawn by the crowd: somebody with a skeleton of their own stands in. Their clock goes on. */
  public onAdvance: ((seconds:number)=>void) | undefined;
  public marketHand: 'Left'|'Right'|undefined;
  public partner: CrowdPerson | undefined;
  public hidden = false;
  /** Eight numbers for the `lighting` of the crowd, where it has one. */
  public light: Float32Array | undefined;
  public phase: number;
  /** The crowd's own note, so that nobody at the edge of a distance changes to and fro. */
  public tier: CrowdTier | null = null;
  private clip: BeingClip = 'idle';
  private left: { readonly clip: BeingClip; readonly phase: number } | null = null;
  private sprint = false;
  private previousSprint = false;
  private changingSpeed = false;
  private fade = 1;
  private duration?: number;
  private held = false;

  public constructor(public readonly look: number, public readonly palette: number, public readonly motion: Mover, phase: number) {
    this.phase = phase;
  }

  public get doing(): BeingClip {
    return this.clip;
  }

  public get moment(): CrowdMoment {
    return { clip: this.clip, phase: this.phase, speed: this.speed, from: this.left && this.fade < 1 ? { ...this.left, share: this.fade } : null };
  }

  public play(clip: BeingClip): void {
    if (!this.motion.clips.includes(clip)) throw new Error(`This body has no clip "${clip}": ${this.motion.clips.join(', ')}.`);
    this.duration = undefined;
    this.held = false;
    if (clip === this.clip) return;
    this.previousSprint=this.sprint;
    this.sprint=false;
    this.changingSpeed=false;
    this.left = { clip: this.clip, phase: this.phase };
    this.fade = 0;
    this.clip = clip;
    if (this.motion.once?.has(clip)) this.phase = 0;
  }

  /** Puts them at a moment of a clip, for a host that keeps the time itself. They stay there until told otherwise. */
  public pose(clip: BeingClip, phase: number): void {
    if (!Number.isFinite(phase)) throw new Error('Invalid moment of a clip.');
    this.play(clip);
    this.phase = shareOf(this.motion, clip, phase);
    this.held = true;
  }

  /** Whether what they do is over: only a clip that is done once ever is. */
  public get done(): boolean {
    return this.phase >= 1 && !!this.motion.once?.has(this.clip);
  }

  /** Start a coordinated exchange at a given moment in a shared cycle. */
  public synchronize(clip: BeingClip, seconds: number, phase = 0): void {
    if (!Number.isFinite(seconds) || seconds <= 0 || !Number.isFinite(phase)) throw new Error('Invalid shared cycle.');
    this.play(clip);
    this.phase = phase-Math.floor(phase);
    this.duration = seconds;
  }

  public advance(seconds: number): void {
    const profile=this.motion.locomotion;
    let rate:number;
    if (profile && !this.duration && (this.clip==='walk'||this.clip==='run')) {
      const { speeds }=profile;
      const speed=this.speed??speeds[this.clip];
      if (!Number.isFinite(speed)||speed<0) throw new RangeError('Invalid crowd speed.');
      const sprint=this.clip==='run' && speed>speeds.run+(speeds.sprint-speeds.run)*(this.sprint?.42:.58);
      if (this.fade>=1 && sprint!==this.sprint) {
        this.left={clip:this.clip,phase:this.phase};
        this.previousSprint=this.sprint;
        this.sprint=sprint;
        this.changingSpeed=true;
        this.fade=0;
        const old=profile.baked[this.previousSprint?'sprint':'run'].stance;
        const next=profile.baked[sprint?'sprint':'run'].stance;
        const half=this.phase>=.5?.5:0;
        const t=this.phase-half;
        this.phase=half+(t<old?t*next/old:next+(t-old)*(.5-next)/(.5-old));
      }
      rate=speed/profile.baked[this.sprint?'sprint':this.clip].stride;
    } else rate=this.duration ? 1/this.duration : rateOf(this.motion,this.clip,this.speed);
    if (!this.held) this.phase=shareOf(this.motion,this.clip,this.phase+seconds*rate);
    this.fade = Math.min(1, this.fade + seconds / (this.changingSpeed?.16:CROWD_FADE));
    this.onAdvance?.(seconds);
  }

  /** Two rows of the motion texture and how far it is from one to the other. */
  public frames(out: Float32Array, at: number, base: number): void {
    const row = (clip: BeingClip, frame: number, sprint=this.sprint): number => base + (sprint ? this.motion.clips.length*BAKED_FRAMES : bakedRow(this.motion, clip)) + Math.floor(frame) % BAKED_FRAMES;
    const once = !!this.motion.once?.has(this.clip);
    const frame = this.phase * (once ? BAKED_FRAMES - 1 : BAKED_FRAMES);
    if (this.left && this.fade < 1) {
      out[at] = row(this.left.clip, this.left.phase * (this.motion.once?.has(this.left.clip) ? BAKED_FRAMES - 1 : BAKED_FRAMES),this.previousSprint);
      out[at + 1] = row(this.clip, frame);
      out[at + 2] = this.fade;
      return;
    }
    out[at] = row(this.clip, frame);
    out[at + 1] = row(this.clip, once ? Math.min(BAKED_FRAMES - 1, frame + 1) : frame + 1);
    out[at + 2] = frame - Math.floor(frame);
  }
}
