import { street } from '../../config/activities.generated.json';
import type { NpcWear } from '../catalog';
import { NPC_CLIPS, type NpcClip } from '../motion/clips';
import type { CrowdPerson } from './CrowdPerson';
import { TownRoutine, type RoutineName } from './TownRoutine';

type Job = NpcClip | Exclude<RoutineName, 'market' | 'practice'>;
type Stop = { job: Job; routine?: TownRoutine; partner?: CrowdPerson };

function jobFor(intent: string, { left, right }: Pick<NpcWear, 'left' | 'right'>): Job {
  const free = left === 'none' && right === 'none';
  switch (intent) {
    case 'farm':
      return right === 'fork' ? 'field' : free ? 'farm' : 'tend';
    case 'wood':
      return right === 'axe' && left === 'none' ? 'wood' : 'inspect';
    case 'workshop':
      return right === 'hammer' ? 'hammer' : free ? 'workshop' : 'inspect';
    case 'buy':
    case 'sell':
      return free ? intent : 'inspect';
    default:
      return NPC_CLIPS.includes(intent as NpcClip) ? (intent as NpcClip) : 'idle';
  }
}

function solo(actor: CrowdPerson, stop: Stop): void {
  const job = stop.job;
  if (job === 'field' || job === 'farm' || job === 'wood' || job === 'workshop') {
    stop.routine = new TownRoutine(job, [actor], actor.phase);
  } else actor.play(job === 'buy' || job === 'sell' ? 'inspect' : job);
}

/** One per town. Hosts own navigation and choose when a resident can stop. */
export class TownActivities {
  private readonly stops = new Map<CrowdPerson, Stop>();
  public onTransfer?: (buyer: CrowdPerson, seller: CrowdPerson, cycle: number) => void;
  private dirty = false;

  public set(actor: CrowdPerson, intent: string, wear: Pick<NpcWear, 'left' | 'right'>): void {
    const job = jobFor(intent, wear);
    if (this.stops.get(actor)?.job === job) return;
    this.remove(actor);
    const stop = { job };
    this.stops.set(actor, stop);
    solo(actor, stop);
    this.dirty = true;
  }

  public remove(actor: CrowdPerson): void {
    const stop = this.stops.get(actor);
    if (!stop) return;
    this.stops.delete(actor);
    actor.partner = undefined;
    if (stop.partner) stop.partner.partner = undefined;
    stop.routine?.release();
    if (stop.partner) {
      const other = this.stops.get(stop.partner)!;
      delete other.partner;
      delete other.routine;
      solo(stop.partner, other);
      this.dirty = true;
    }
  }

  private match(): void {
    this.dirty = false;
    for (const [a, first] of this.stops) {
      if (first.partner || (first.job !== 'buy' && first.job !== 'guard')) continue;
      const shopping = first.job === 'buy';
      for (const [b, second] of this.stops) {
        if (a === b || second.partner || second.job !== (shopping ? 'sell' : 'guard')) continue;
        const distance = Math.hypot(a.x - b.x, a.z - b.z);
        if (distance < street.minimumDistance || distance > street.maximumDistance || Math.abs(a.y - b.y) > street.maximumRise)
          continue;
        a.partner = b;
        b.partner = a;
        first.partner = b;
        second.partner = a;
        first.routine = new TownRoutine(shopping ? 'market' : 'practice', [a, b]);
        if (shopping && this.onTransfer) first.routine.onTransfer = (cycle) => this.onTransfer?.(a, b, cycle);
        break;
      }
    }
  }

  /** After setting positions, immediately before advancing every participating crowd. */
  public step(seconds: number): void {
    if (this.dirty) this.match();
    for (const [actor, { partner, routine }] of this.stops) {
      if (partner) {
        const angle = Math.atan2(partner.x - actor.x, partner.z - actor.z) - actor.yaw;
        const limit = seconds * street.turnSpeed;
        actor.yaw += Math.max(-limit, Math.min(limit, Math.atan2(Math.sin(angle), Math.cos(angle))));
      }
      routine?.step(seconds);
    }
  }
}
