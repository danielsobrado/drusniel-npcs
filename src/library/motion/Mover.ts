import type { NpcPose } from './solve';

export interface MoveState<Clip extends string = string> {
  readonly clip: Clip;
  /** Seconds since any moment, the same one from call to call. */
  readonly periodic?: boolean;
  readonly time: number;
  /** Share of a step gone, for `walk` and `run`: add `stepRate(speed)` × seconds to it. Other clips go by `time`. */
  readonly phase?: number | undefined;
  /** Metres a second. The natural pace if left out. */
  readonly speed?: number | undefined;
  /** Where they look, from straight ahead: radians to their left and up. */
  readonly gaze?: readonly [turn: number, rise: number] | undefined;
}

/** How one body moves, whatever it stands on. Any moment can be asked for in any order. */
export interface Mover<Clip extends string = string> {
  readonly locomotion?: import('./locomotionProfile').LocomotionProfile;
  readonly clips: readonly Clip[];
  /** Clips that are done once and end in a pose of their own. The others go round. */
  readonly once?: ReadonlySet<string>;
  /** Metres a second it walks and runs by itself. */
  readonly pace: number;
  readonly runPace: number;
  /** Rounds of a walk or a run a second at a speed: just so many that a foot on the ground stays where it is. */
  stepRate(clip: 'walk' | 'run', speed: number): number;
  seconds(clip: Clip): number;
  at(state: MoveState<Clip>): NpcPose;
}

export const goes = (clip: string): clip is 'walk' | 'run' => clip === 'walk' || clip === 'run';

/** How far through a clip somebody is, from 0 to 1, by a clock that only goes on. */
export const shareOf = ({ once }: Pick<Mover, 'once'>, clip: string, clock: number): number => (once?.has(clip) ? Math.min(1, Math.max(0, clock)) : clock - Math.floor(clock));

/** Rounds of any clip a second. */
export const rateOf = (mover: Mover, clip: string, speed?: number): number => (goes(clip) ? mover.stepRate(clip, speed ?? (clip === 'walk' ? mover.pace : mover.runPace)) : 1 / mover.seconds(clip));
