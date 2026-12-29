import settings from '../../config/activities.generated.json';
import { CLIP_SECONDS, NPC_CLIPS, type NpcClip } from '../motion/clips';
import type { CrowdPerson } from './CrowdPerson';

export type RoutineName = 'market' | 'practice' | 'farm' | 'field' | 'workshop' | 'wood';
export const TOWN_ROUTINES = Object.keys(settings.routines) as RoutineName[];

/** A shared beat keeps both sides of a gesture together despite different body tempos. */
export class TownRoutine {
  private readonly beats: readonly { clips: NpcClip[]; duration: number }[];
  private time = 0;
  private midpoint = Infinity;
  private lastTransfer = -1;
  public onTransfer?: (cycle: number) => void;
  private index = 0;
  private elapsed = 0;
  private readonly period: number;

  public constructor(
    public readonly name: RoutineName,
    private readonly actors: readonly CrowdPerson[],
    offset = 0
  ) {
    if (!settings.routines[name] || new Set(actors).size !== actors.length || !Number.isFinite(offset))
      throw new Error('Invalid town routine.');
    this.beats = settings.routines[name].map((row) => {
      const clips = row as NpcClip[];
      if (
        clips.length !== actors.length ||
        clips.some((clip, i) => !NPC_CLIPS.includes(clip) || !actors[i]!.motion.clips.includes(clip))
      ) {
        throw new Error('Incompatible participants for ' + name);
      }
      const duration = Math.max(
        ...clips.map((clip) =>
          clip === 'idle' ? settings.plaza.rest : clip === 'guard' ? settings.plaza.guard : CLIP_SECONDS[clip]
        )
      );
      return { clips, duration };
    });
    this.period = this.beats.reduce((total, beat) => total + beat.duration, 0);
    if (name === 'market') {
      const exchange = this.beats.findIndex(({ clips }) => clips[0] === 'buy' && clips[1] === 'sell');
      this.midpoint = this.beats.slice(0, exchange).reduce((sum, b) => sum + b.duration, 0) + this.beats[exchange]!.duration / 2;
    }
    this.seekSeconds((offset - Math.floor(offset)) * this.period);
  }

  public seekSeconds(seconds: number): void {
    if (!Number.isFinite(seconds) || seconds < 0) throw new RangeError('Invalid town time.');
    this.time = seconds;
    this.index = 0;
    this.seek(seconds % this.period, 0);
    this.owner();
  }

  private owner(): void {
    if (this.name !== 'market') return;
    const bought = this.time % this.period >= this.midpoint;
    this.actors[0]!.marketHand = bought ? 'Right' : undefined;
    this.actors[1]!.marketHand = bought ? undefined : 'Left';
  }

  private seek(t: number, advance: number): void {
    while (t >= this.beats[this.index]!.duration) {
      t -= this.beats[this.index]!.duration;
      this.index = (this.index + 1) % this.beats.length;
    }
    this.elapsed = t;
    const { clips, duration } = this.beats[this.index]!;
    this.actors.forEach((actor, i) => actor.synchronize(clips[i]!, duration, (t - advance) / duration));
  }

  /** Call once immediately before crowd.update with the same delta in seconds. */
  public step(seconds: number): void {
    if (!Number.isFinite(seconds) || seconds < 0 || this.time + seconds > Number.MAX_SAFE_INTEGER)
      throw new Error('Invalid town delta.');
    const start = this.time;
    this.time += seconds;
    this.elapsed += seconds;
    if (this.elapsed >= this.beats[this.index]!.duration) this.seek(this.elapsed % this.period, seconds);
    if (this.name !== 'market') return;
    this.owner();
    const last = Math.floor((this.time - this.midpoint) / this.period);
    const first = Math.max(this.lastTransfer + 1, Math.floor((start - this.midpoint) / this.period) + 1);
    if (last < first) return;
    this.lastTransfer = last;
    if (this.onTransfer) for (let cycle = first; cycle <= last; cycle++) this.onTransfer(cycle);
  }

  public release(): void {
    for (const actor of this.actors) {
      if (this.name === 'market') actor.marketHand = undefined;
      actor.play('idle');
    }
  }
}
