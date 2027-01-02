import type { BodyForm } from '../forms';
import { lerp, smooth } from '../vec';
import { RUN, WALK, rolled, type Gait } from './gait';
import { armBetween, both, type ArmAt, type FootAt, type Stance } from './Stance';

/** How much shorter than legs' the steps of eight legs are. They are as much quicker, so that no foot slides. */
export const STEP: Readonly<Record<BodyForm, number>> = { legs: 1, spider: 0.75, coil: 0.8 };

/** Eight legs are never all off the ground, however fast they go. */
const SCURRY: Gait = { ...RUN, stance: 0.54, lift: 0.14 };
export const gaitOf = (clip: 'walk' | 'run', form: BodyForm): Gait => (clip === 'walk' ? WALK : form === 'spider' ? SCURRY : RUN);
/** How far the hips come down in a fall, in leg lengths, until what is under them lies on the ground. */
const DROP: Readonly<Record<BodyForm, number>> = { legs: 0, spider: 0.75, coil: 0.84 };

/** How an arm lies beside a chest that is on the ground. What the hand held lies flat. */
const SPREAD: ArmAt = { reach: [0.78, 0.4, 0.14], pole: [0.3, -0.8, -0.3], grasp: 'free', curl: 0.35 };
/** Where the hands of somebody are whose body goes on in front of them and beside them. */
const FOLDED: ArmAt = { reach: [0.3, -0.56, 0.42], pole: [0.75, -0.5, -0.5], grasp: 'free', curl: 0.3 };
/** How far over the chest and the head go, in radians. */
const PRONE = 2.05, FACE_DOWN = 1.45, FLAT = Math.PI / 2;

/** The foot without the roll of heel and toes, which a tip that only stands has not. */
function tip({ at, pitch }: FootAt): FootAt {
  const { y, z } = rolled(pitch);
  return { at: [0, Math.max(0, at[1] - y), at[2] - z], pitch: 0, out: 0 };
}

/**
 * What legs do, done by another body. It cannot go over backwards, for there is an abdomen or a tail behind: whoever falls
 * sinks down and lies on their chest.
 */
export function inForm(stance: Stance, form: BodyForm): Stance {
  if (form === 'legs') return stance;
  const fallen = Math.min(1, (stance.over ?? 0) / (Math.PI / 2));
  const [x, y, z] = stance.hip;
  const [nod, turn, tilt] = stance.chest;
  const { over: _, ...rest } = stance;
  const above = (at: ArmAt): ArmAt => (form === 'spider' && at.grasp === 'free' ? armBetween(at, FOLDED, 0.8 * smooth(-0.55, -0.85, at.reach[1])) : at);
  // So much body sinks between its steps.
  const sink = form === 'spider' ? y * 1.8 : y;
  return {
    ...rest,
    hip: [x * 0.7, lerp(Math.min(-0.02, sink), -DROP[form], fallen), lerp(form === 'coil' ? 0 : z * 0.5, 0, fallen)],
    hipTurn: [0, stance.hipTurn[1] * 0.5, 0],
    chest: [lerp(nod, PRONE, fallen), turn * (1 - fallen), tilt * (1 - fallen)],
    head: [lerp(stance.head[0], FACE_DOWN, fallen), lerp(stance.head[1], 0.5, fallen), stance.head[2] * (1 - fallen)],
    feet: both((side) => tip(stance.feet[side])),
    arms: fallen > 0 ? both((side) => ({ ...armBetween(above(stance.arms[side]), SPREAD, fallen), toolPitch: FLAT * fallen })) : both((side) => above(stance.arms[side]))
  };
}

/** Turns of a tail's three joints at a share of a clip: a bend that runs down it, wide on the way and slight at rest. */
export function tailWave(phase: number, going: boolean): readonly [number, number, number] {
  const wide = going ? 0.24 : 0.035;
  return [0, 1, 2].map((joint) => wide * (1 + joint * 0.45) * Math.sin(phase * Math.PI * 2 - joint * 1.15)) as unknown as [number, number, number];
}
