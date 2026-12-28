import settings from '../../config/activities.generated.json';
import { CLIP_SECONDS, NPC_CLIPS, type NpcClip } from '../motion/clips';
import type { CrowdPerson } from './CrowdPerson';

export type RoutineName = 'market'|'practice'|'farm'|'field'|'workshop'|'wood';
export const TOWN_ROUTINES = Object.keys(settings.routines) as RoutineName[];

/** A shared beat keeps both sides of a gesture together despite different body tempos. */
export class TownRoutine {
  private readonly beats: readonly { clips: NpcClip[]; duration: number }[];
  private index = 0;
  private elapsed = 0;
  private readonly period: number;

  public constructor(public readonly name: RoutineName, private readonly actors: readonly CrowdPerson[], offset = 0) {
    if (!settings.routines[name] || new Set(actors).size !== actors.length || !Number.isFinite(offset)) throw new Error('Invalid town routine.');
    this.beats = settings.routines[name].map(row => {
      const clips = row as NpcClip[];
      if (clips.length !== actors.length || clips.some((clip,i) => !NPC_CLIPS.includes(clip) || !actors[i]!.motion.clips.includes(clip))) {
        throw new Error('Incompatible participants for '+name);
      }
      const duration = Math.max(...clips.map(clip => clip === 'idle' ? settings.plaza.rest : clip === 'guard' ? settings.plaza.guard : CLIP_SECONDS[clip]));
      return { clips,duration };
    });
    this.period = this.beats.reduce((total,beat)=>total+beat.duration,0);
    this.seek((offset-Math.floor(offset))*this.period,0);
  }

  private seek(t: number, advance: number): void {
    while (t >= this.beats[this.index]!.duration) {
      t -= this.beats[this.index]!.duration;
      this.index = (this.index+1)%this.beats.length;
    }
    this.elapsed = t;
    const {clips,duration} = this.beats[this.index]!;
    this.actors.forEach((actor,i) => actor.synchronize(clips[i]!,duration,(t-advance)/duration));
  }

  /** Call once immediately before crowd.update with the same delta in seconds. */
  public step(seconds: number): void {
    if (!Number.isFinite(seconds) || seconds<0) throw new Error('Invalid town delta.');
    this.elapsed += seconds;
    if (this.elapsed >= this.beats[this.index]!.duration) this.seek(this.elapsed%this.period,seconds);
  }

  public release(): void {
    for (const actor of this.actors) actor.play('idle');
  }
}
