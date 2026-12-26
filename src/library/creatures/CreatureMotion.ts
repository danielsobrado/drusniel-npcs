import type { MoveState, Mover } from '../motion/Mover';
import { goes } from '../motion/Mover';
import type { NpcPose } from '../motion/solve';
import { clamp, smooth } from '../vec';
import type { CreatureDna } from './CreatureDna';
import { buildCreatureFrame, type CreatureFrame } from './CreatureFrame';
import { FEET, GAITS, pawAt, type CreatureGait, type Foot, type PawAt } from './gaits';
import { CreatureSolver, type Bearing } from './solveCreature';

/** `idle`, `walk` and `run` stand where they do in the list of people, so that a crowd reads both alike. */
export const CREATURE_CLIPS = ['idle', 'alert', 'walk', 'run', 'eat', 'rest', 'attack', 'fly'] as const;
export type CreatureClip = (typeof CREATURE_CLIPS)[number];

const SECONDS: Readonly<Record<CreatureClip, number>> = { idle: 8, alert: 6, walk: 1, run: 0.6, eat: 7, rest: 9, attack: 1.5, fly: 1.1 };
/** A dog's legs, in metres, and how fast they walk. All others go by the root of their length against it. */
const DOG = { leg: 0.42, walk: 1.05, trot: 2.6, gallop: 6.2 };
const TURN = Math.PI * 2;
const wave = (phase: number, times = 1, shift = 0): number => Math.sin((phase * times + shift) * TURN);
const STILL: PawAt = { y: 0, z: 0, fold: 0, pitch: 0 };
const onAll = (paw: (foot: Foot) => PawAt): Readonly<Record<Foot, PawAt>> => Object.fromEntries(FEET.map((foot) => [foot, paw(foot)])) as Record<Foot, PawAt>;

const STANDING: Bearing = { drop: 0, ahead: 0, up: 0, pitch: 0, roll: 0, yaw: 0, flex: 0, neck: 0, head: 0, turn: 0, tilt: 0, jaw: 0, ears: 0, tail: 0, wag: 0, fold: 1, flap: 0, paws: onAll(() => STILL) };

/** How one creature moves. Like a person's movements it knows nothing of time but what it is told. */
export class CreatureMotion implements Mover<CreatureClip> {
  public readonly clips: readonly CreatureClip[];
  public readonly pace: number;
  public readonly runPace: number;
  private readonly frame: CreatureFrame;
  private readonly solver: CreatureSolver;
  private readonly walking: CreatureGait;
  private readonly running: CreatureGait;
  /** Turn of the neck that brings the mouth to the ground. */
  private readonly graze: number;
  private readonly winged: boolean;

  public constructor(private readonly dna: CreatureDna) {
    this.frame = buildCreatureFrame(dna);
    this.solver = new CreatureSolver(this.frame);
    this.winged = dna.body.wings > 0.05;
    this.clips = this.winged ? CREATURE_CLIPS : CREATURE_CLIPS.filter((clip) => clip !== 'fly');
    const four = this.frame.fourLegs;
    this.walking = four ? GAITS.walk : GAITS.stalk;
    this.running = four ? GAITS[dna.manner.run] : GAITS.stride;
    const swiftness = Math.sqrt(this.frame.legLength / DOG.leg) * dna.manner.energy;
    this.pace = DOG.walk * swiftness;
    this.runPace = (four && dna.manner.run === 'gallop' ? DOG.gallop : DOG.trot) * swiftness * (four ? 1 : 1.2);
    this.graze = this.solver.reachGround({ ...STANDING, pitch: 0.1 });
  }

  private stride(clip: 'walk' | 'run', speed: number): number {
    return clamp(Math.sqrt(speed / (clip === 'walk' ? this.pace : this.runPace)), 0.3, 1.18);
  }

  public stepRate(clip: 'walk' | 'run', speed: number): number {
    const gait = clip === 'walk' ? this.walking : this.running;
    return (speed * gait.duty) / (2 * gait.reach * this.stride(clip, speed) * this.frame.legLength);
  }

  public seconds(clip: CreatureClip): number {
    return goes(clip) ? 1 / this.stepRate(clip, clip === 'walk' ? this.pace : this.runPace) : (SECONDS[clip] / this.dna.manner.energy) * (clip === 'fly' ? Math.sqrt(this.frame.tall / 1.7) : 1);
  }

  public at({ clip, time, phase, speed, gaze = [0, 0] }: MoveState<CreatureClip>): NpcPose {
    const p = phase ?? time / this.seconds(clip) + this.dna.manner.phase;
    const own = goes(clip) ? this.going(clip, p, this.stride(clip, speed ?? (clip === 'walk' ? this.pace : this.runPace))) : this.standing(clip, p - Math.floor(p));
    const [turn, rise] = [clamp(gaze[0], -1.3, 1.3), clamp(gaze[1], -0.6, 0.6)];
    const breath = Math.sin((time + this.dna.seed * 40) * 1.7);
    return this.solver.solve({ ...own, turn: own.turn * (turn === 0 ? 1 : 0.3) + turn, head: own.head - rise * 0.8, flex: own.flex + breath * 0.006, ears: own.ears + flick(time + this.dna.seed * 90) });
  }

  private going(clip: 'walk' | 'run', phase: number, stride: number): Bearing {
    const gait = clip === 'walk' ? this.walking : this.running;
    const fast = clip === 'run';
    const bounce = wave(phase, gait.beats, fast ? 0.1 : 0.32);
    return {
      ...STANDING,
      drop: gait.sink - gait.bob * bounce * stride,
      pitch: gait.rock * wave(phase, 1, 0.2) * stride + (this.frame.fourLegs ? 0 : fast ? 0.12 : 0.03),
      flex: gait.flex * wave(phase, 1, 0.55) * stride,
      roll: fast ? 0 : 0.02 * wave(phase), yaw: fast ? 0 : 0.03 * wave(phase, 1, 0.25),
      neck: (fast ? 0.12 : 0.02) + 0.035 * wave(phase, gait.beats, 0.6) * stride,
      head: fast ? -0.12 : -0.02, jaw: fast ? 0.18 : 0, ears: fast ? -0.45 : 0,
      tail: fast ? -(this.dna.body.tailRise * Math.PI) / 260 : 0.08, wag: 0.12 * wave(phase),
      paws: onAll((foot) => pawAt(gait, phase + gait.phases[foot], stride))
    };
  }

  private standing(clip: Exclude<CreatureClip, 'walk' | 'run'>, p: number): Bearing {
    const tame = this.dna.kind === 'dog';
    const calm: Bearing = { ...STANDING, drop: 0.012 + 0.006 * wave(p), roll: 0.018 * Math.tanh(wave(p) * 2), turn: 0.32 * wave(p, 1, 0.1) * smooth(0, 0.4, Math.abs(wave(p, 1, 0.1))), neck: 0.05 * wave(p, 2, 0.3), wag: tame ? 0.4 * wave(p, 9) : 0.16 * wave(p, 2), fold: 1 - (this.winged ? 0.05 * (1 + wave(p, 2)) : 0) };
    switch (clip) {
      case 'idle': return calm;
      case 'alert': return { ...calm, drop: 0, neck: -0.28, head: 0.24, turn: 0.55 * Math.tanh(wave(p) * 3), ears: 0.2, tail: 0.35, wag: 0.05 * wave(p, 2), fold: this.winged ? 0.62 : 1, flap: 0.05 * wave(p, 2) };
      case 'eat': {
        const down = smooth(0, 0.1, p) * smooth(1, 0.9, p);
        const chew = Math.max(0, wave(p, 12)) * down;
        return { ...calm, pitch: 0.1 * down, neck: this.graze * down + 0.03 * wave(p, 6) * down, head: 0.06 * wave(p, 12) * down, turn: 0.16 * wave(p, 1) * down, jaw: 0.3 * chew, drop: 0.012 };
      }
      case 'rest': return this.lying(p);
      case 'attack': return this.lunge(p);
      case 'fly': {
        const beat = wave(p);
        return {
          ...STANDING, up: 1.5 - 0.09 * wave(p, 1, 0.25), pitch: this.frame.fourLegs ? -0.12 : -0.05, neck: 0.12 + 0.05 * wave(p, 1, 0.3), head: -0.1, tail: 0.15 + 0.1 * wave(p, 1, 0.4), wag: 0.06 * beat, fold: 0.1 * smooth(0, -1, wave(p, 1, 0.25)), flap: 0.62 * beat + 0.08,
          paws: onAll((foot) => ({ y: 0.26, z: foot.endsWith('Hind') ? -0.42 : -0.3, fold: foot.endsWith('Hind') ? 0.95 : 0.8, pitch: 1.1 }))
        };
      }
    }
  }

  /** On the belly, legs under it. */
  private lying(p: number): Bearing {
    const { frame } = this;
    const { body } = this.dna;
    const belly = frame.tall - frame.deep * Math.max(1, body.belly);
    const drop = (belly - frame.tall * 0.015) / frame.legLength;
    return {
      ...STANDING, drop, neck: 0.12 + 0.04 * wave(p), head: 0.05, turn: 0.35 * wave(p, 1, 0.2), ears: -0.1, tail: -0.35, wag: 0.1 * wave(p),
      paws: onAll((foot) => (foot.endsWith('Hind') ? { y: 0, z: frame.fourLegs ? 0.34 : 0.4, fold: -1.25, pitch: 0 } : { y: 0, z: this.dna.form.foot === 'hoof' ? 0.02 : this.solver.layFront(drop), fold: this.dna.form.foot === 'hoof' ? 1.35 : -1.45, pitch: this.dna.form.foot === 'hoof' ? 1.2 : 0 }))
    };
  }

  /** Back on its haunches, then forward at once: with the jaws, or with what stands on its head. */
  private lunge(p: number): Bearing {
    const back = smooth(0, 0.34, p) * smooth(0.5, 0.36, p);
    const out = smooth(0.36, 0.48, p) * smooth(0.95, 0.62, p);
    const butts = this.dna.features.horns > 0.15 && this.dna.form.foot === 'hoof';
    return {
      ...STANDING, drop: 0.06 * back + 0.05 * out, ahead: -0.16 * back + 0.24 * out, pitch: -0.08 * back + 0.07 * out,
      neck: (butts ? 0.5 : -0.3) * back + (butts ? 0.42 : 0.24) * out, head: (butts ? 0.65 : 0.16) * back + (butts ? 0.2 : -0.2) * out,
      jaw: butts ? 0 : smooth(0.18, 0.4, p) * smooth(0.56, 0.48, p) * 1.1 + 0.12 * out, ears: -0.6 * Math.max(back, out), tail: 0.35 * out, wag: 0.1 * wave(p, 2),
      fold: this.winged ? 1 - 0.6 * Math.max(back, out) : 1, flap: 0.2 * out
    };
  }
}

/** An ear twitches every few seconds. */
function flick(time: number): number {
  const beat = Math.floor(time / 2.9);
  const at = time - beat * 2.9 - 1 - Math.abs(Math.sin(beat * 5.1)) * 1.4;
  return at < 0 || at > 0.3 ? 0 : -0.45 * Math.sin((at / 0.3) * Math.PI);
}
