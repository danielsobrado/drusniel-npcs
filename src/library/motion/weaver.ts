import art from '../../config/appearance.generated.json';
import { segmentAxes, WEAVER_SEGMENTS, type WeaverLeg } from '../rig/weaver';
import { add, along, axisAngle, clamp, lerp, multiply, normalize, rotate, smooth, sub, type Quat, type Vec3 } from '../vec';
import type { NpcClip } from './clips';
import type { Footing } from './contacts';
import { swingZ, type Gait } from './gait';
import { bend } from './twoBones';

/** What eight legs and an abdomen do at one moment. Tips are in metres, from the spot they stand over. */
export interface WeaverStance {
  readonly legs: readonly WeaverLeg[];
  readonly hips: Vec3;
  readonly tips: readonly Vec3[];
  /** 0 on their feet to 1 lying. */
  readonly fallen: number;
  readonly abdomen: Quat;
}

export interface WeaverStep {
  readonly clip: NpcClip;
  readonly phase: number;
  /** How they go, and half the way a tip travels while it stands, in metres. Nothing where they stay. */
  readonly going?: { readonly gait: Gait; readonly reach: number } | undefined;
  readonly fallen: number;
  readonly legLength: number;
  readonly ground?: Footing | undefined;
}

/** Each pair steps a little after the one behind it, as a ripple that runs forward. */
const RIPPLE = 0.035;
/** A moment's lift and nothing before or after it. */
const lifted = (from: number, to: number, p: number): number => Math.sin(Math.PI * clamp((p - from) / (to - from))) ** 2;

function tipOf(leg: WeaverLeg, { clip, phase, going, fallen, legLength }: WeaverStep): Vec3 {
  const rest = leg.points[3];
  if (going) {
    const { gait: { stance, lift }, reach } = going;
    const cycle = phase + leg.set * 0.5 - (3 - leg.pair) * RIPPLE;
    const p = cycle - Math.floor(cycle);
    if (p < stance) return along(rest, [0, 0, 1], reach * (1 - (2 * p) / stance));
    const w = (p - stance) / (1 - stance);
    return add(rest, [0, legLength * (0.08 + lift) * Math.sin(Math.PI * w) ** 1.5, swingZ(reach, stance, w)]);
  }
  const p = phase - Math.floor(phase);
  // They rear their first legs at whom they strike, and feel about with one now and then while they wait.
  const rear = clip === 'strike' && leg.pair === 0 ? lifted(0.05, 0.75, p) : 0;
  const feel = clip === 'idle' && leg.pair < 2 && leg.set === 0 ? lifted(0.3 + leg.pair * 0.3, 0.42 + leg.pair * 0.3, p) : 0;
  // Nothing holds them out any more, and they curl in under the body, no two alike.
  const curl = fallen * (0.5 + 0.13 * Math.sin(leg.pair * 2.3 + leg.set * 1.9));
  return add(along(rest, leg.out, legLength * (rear * 0.12 - curl)), [0, legLength * (rear * 0.75 + feel * 0.12), legLength * (rear * 0.2 + feel * 0.05)]);
}

/** Brings a tip to the height of the ground under it. */
function onGround(tip: Vec3, { origin, yaw, sample }: Footing): Vec3 {
  const [c, s] = [Math.cos(yaw), Math.sin(yaw)];
  const hit = sample(origin[0] + tip[0] * c + tip[2] * s, origin[2] + tip[2] * c - tip[0] * s);
  const rise = hit ? hit.height - origin[1] : 0;
  return Number.isFinite(rise) && Math.abs(rise) <= art.motion.stepLimit ? [tip[0], tip[1] + rise, tip[2]] : tip;
}

export function weaverAt(legs: readonly WeaverLeg[], hips: Vec3, step: WeaverStep): WeaverStance {
  const { phase, going, fallen, ground } = step;
  const turn = phase * Math.PI * 2;
  const live = 1 - fallen;
  // The abdomen is heavy and comes after: it nods twice a round and swings once.
  const nod = (going ? 0.035 * Math.sin(turn * 2 - 1.1) : 0.012 * Math.sin(turn)) * live - 0.05 * fallen;
  const swing = (going ? 0.06 * Math.sin(turn - 0.9) : 0.01 * Math.sin(turn - 1)) * live + 0.12 * fallen;
  return {
    legs, hips, fallen, abdomen: multiply(axisAngle([0, 1, 0], swing), axisAngle([1, 0, 0], nod)),
    tips: legs.map((leg) => (ground ? onGround(tipOf(leg, step), ground) : tipOf(leg, step)))
  };
}

/** Turns every bone of every leg so that its tip is where it should be, wherever the body is. */
export function weave(world: Map<string, Quat>, { legs, hips, tips, fallen, abdomen }: WeaverStance, moved: Vec3): void {
  const body = world.get('Hips')!;
  world.set('Abdomen', multiply(body, abdomen));
  legs.forEach((leg, i) => {
    const [socket, , ankle, tip] = leg.points;
    const from = add(add(hips, moved), rotate(body, sub(socket, hips)));
    const to = sub(tips[i]!, from);
    const flat = Math.hypot(to[0], to[2]);
    const out: Vec3 = flat > leg.lengths[0] * 0.2 ? [to[0] / flat, 0, to[2] / flat] : leg.out;
    const foot = sub(tip, ankle);
    // The foot keeps its slant, and folds in with the rest of a leg that gives way.
    const slant = lerp(Math.hypot(foot[0], foot[2]) / -foot[1], -0.9, smooth(0.2, 1, fallen));
    const down = normalize([out[0] * slant, -1, out[2] * slant]);
    const { upper, lower } = bend(along(to, down, -leg.lengths[2]), [0, 1, 0], leg.lengths[0], leg.lengths[1]);
    [upper, lower, down].forEach((way, k) => world.set(leg.id + WEAVER_SEGMENTS[k], multiply(segmentAxes(way, out), leg.rest[k]!)));
  });
}
