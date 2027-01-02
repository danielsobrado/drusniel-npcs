import activities from '../../config/activities.generated.json';
import { ACTIVITIES, ONCE, activityAt } from './activities';
import { MESH2MOTION_CLIP_IDS, type Mesh2MotionClipId } from './mesh2motion';
import { clamp, lerp, smooth, type Vec3 } from '../vec';
import type { Side } from '../rig/Frame';
import { RUN, WALK, goAt } from './gait';
import { both, carrying, hanging, type ArmAt, type FootAt, type Stance } from './Stance';

export const NPC_CLIPS = ['idle', 'guard', 'walk', 'run', 'talk', 'hammer', 'tend', 'pray', ...ACTIVITIES] as const;
export type NpcClip = (typeof NPC_CLIPS)[number];
/** All playable NPC clips: procedural clips plus the 20 built-in CC0 Mesh2Motion clips. */
export const ALL_NPC_CLIPS = [...NPC_CLIPS, ...MESH2MOTION_CLIP_IDS] as const;
export type AnyNpcClip = NpcClip | Mesh2MotionClipId;
const MESH2MOTION_SET: ReadonlySet<string> = new Set(MESH2MOTION_CLIP_IDS);
export const isMesh2MotionClip = (clip: string): clip is Mesh2MotionClipId => MESH2MOTION_SET.has(clip);

/** Seconds of one round. Those of `walk` and `run` follow from the speed instead. */
export const CLIP_SECONDS: Readonly<Record<NpcClip, number>> = { idle: 7, guard: 8, walk: 1, run: 0.66, talk: 6, hammer: 1.5, tend: 4.2, pray: 8, ...activities.seconds };

/** What is done against somebody: it begins where it is told to, not each in their own time. */
export const FIGHTING: ReadonlySet<NpcClip> = new Set<NpcClip>(['strike', 'block', 'dodge', 'hurt', 'fall']);

export interface ClipOptions {
  /** Length of the step against the natural one. */
  readonly strike?: number;
  readonly stride: number;
  /** Hands that carry something. */
  readonly held: Readonly<Record<Side, boolean>>;
}

const TURN = Math.PI * 2;
const planted = (x: number, z = 0, out = 0.16): FootAt => ({ at: [x, 0, z], pitch: 0, out });
const wave = (phase: number, times = 1, shift = 0): number => Math.sin((phase * times + shift) * TURN);

/** Weight on one leg, then the other. */
function standing(phase: number, held: ClipOptions['held'], wide = 0.02): Stance {
  const lean = Math.tanh(wave(phase) * 1.8);
  return {
    hip: [lean * 0.034, -0.014 - 0.006 * Math.abs(lean), 0], hipTurn: [0, lean * 0.05, -lean * 0.045], chest: [0.01, -lean * 0.03, lean * 0.03], head: [0.03, wave(phase, 1, 0.12) * 0.13, -lean * 0.02],
    feet: { Left: planted(wide, 0.03), Right: planted(wide, -0.02) },
    arms: both((side) => (held[side] ? carrying(wave(phase, 1, 0.2) * 0.008) : hanging(0.04 + wave(phase, 1, 0.1) * 0.03, 0.075, 0.2 + (side === 'Left' ? 0.06 : 0))))
  };
}

const guard = (phase: number, held: ClipOptions['held']): Stance => {
  const calm = standing(phase, held, 0.075);
  // A hand that is free rests on the belt.
  const belt: ArmAt = { reach: [-0.05, -0.62, 0.32], pole: [1, -0.1, -0.5], grasp: 'free', curl: 0.55 };
  return { ...calm, hip: [calm.hip[0] * 0.4, -0.016, 0], hipTurn: [0, 0, 0], chest: [-0.035, 0, 0], head: [0.02, wave(phase) * 0.34, 0], arms: both((side) => (held[side] ? carrying() : belt)) };
};

const talk = (phase: number, held: ClipOptions['held']): Stance => {
  const calm = standing(phase, held);
  const gesture = (shift: number): ArmAt => {
    const up = smooth(0.1, 0.32, (phase + shift) % 1) * smooth(0.85, 0.6, (phase + shift) % 1);
    const beat = wave(phase, 4) * 0.045 * up;
    const rest = hanging(0.06, 0.08, 0.3);
    const raised: Vec3 = [0.1 + wave(phase, 2) * 0.05, -0.36 + beat, 0.5];
    return { reach: [0, 1, 2].map((k) => lerp(rest.reach[k]!, raised[k]!, up)) as unknown as Vec3, pole: [0.5, -0.4, -1], grasp: 'free', curl: lerp(0.28, 0.1, up) };
  };
  return {
    ...calm, chest: [0.03 + wave(phase, 2) * 0.015, wave(phase, 1, 0.3) * 0.07, 0], head: [0.02 + wave(phase, 3) * 0.045, wave(phase, 2, 0.1) * 0.09, wave(phase, 1, 0.4) * 0.04],
    arms: { Left: held.Left ? carrying() : gesture(0.45), Right: held.Right ? carrying() : gesture(0) },
    jaw: Math.max(0, wave(phase, 17) * 0.6 + wave(phase, 23) * 0.5) * (0.5 + 0.5 * wave(phase, 3))
  };
};

const hammer = (phase: number, swing?: number): Stance => {
  // Up slowly, down at once, a little bounce.
  const up = swing ?? (phase < 0.55 ? smooth(0, 0.5, phase) : phase < 0.68 ? 1 - ((phase - 0.55) / 0.13) ** 2 : 0.09 * Math.sin(clamp((phase - 0.68) / 0.2) * Math.PI));
  return {
    hip: [0, -0.045 - (1 - up) * 0.02, -0.03], hipTurn: [0.12, -0.1 + up * 0.14, 0], chest: [0.3 - up * 0.17, 0.12 - up * 0.34, 0], head: [0.36 - up * 0.08, 0.05, 0],
    feet: { Left: planted(0.06, 0.13), Right: planted(0.06, -0.13, 0.35) },
    arms: {
      Left: { reach: [-0.05, -0.5, 0.56], pole: [0.8, -0.4, -0.7], grasp: 'free', curl: 0.85 },
      Right: { reach: [lerp(-0.12, 0.16, up), lerp(-0.45, 0.14, up), lerp(0.66, 0.34, up)], pole: [0.8, -0.55, -0.5], grasp: 'swing', curl: 1 }
    }
  };
};

const tend = (phase: number): Stance => ({
  hip: [wave(phase) * 0.02, -0.075, -0.07], hipTurn: [0.3, 0, 0], chest: [0.66 + wave(phase, 2) * 0.025, wave(phase) * 0.09, 0], head: [0.68, wave(phase, 1, 0.1) * 0.08, 0],
  feet: { Left: planted(0.05, 0.12), Right: planted(0.05, -0.08) },
  arms: both((side) => {
    const own = side === 'Left' ? 0 : 0.5;
    return { reach: [-0.06 + wave(phase, 2, own) * 0.07, -0.58 + wave(phase, 2, own + 0.25) * 0.06, 0.55 + wave(phase, 1, own) * 0.07], pole: [0.9, -0.1, -0.7], grasp: 'free', curl: 0.55 };
  })
});

const pray = (phase: number, held: ClipOptions['held']): Stance => ({
  ...standing(phase, held, -0.01),
  hip: [0, -0.012, 0], hipTurn: [0, 0, 0], chest: [0.09 + wave(phase) * 0.012, 0, 0], head: [0.36 + wave(phase, 1, 0.1) * 0.05, 0, 0],
  arms: both((side) => (held[side] ? carrying() : { reach: [-0.225, -0.3, 0.42], pole: [0.75, -0.8, -0.2], grasp: 'flat', curl: 0.02 }))
});

/** What the body does in a clip, `phase` of the way through it. */
export function stanceAt(clip: NpcClip, phase: number, { stride, held, strike }: ClipOptions): Stance {
  const p = ONCE.has(clip) ? clamp(phase) : phase - Math.floor(phase);
  switch (clip) {
    case 'idle': return standing(p, held);
    case 'guard': return guard(p, held);
    case 'walk': return goAt(WALK, p, stride, held);
    case 'run': return goAt(RUN, p, stride, held);
    case 'talk': return talk(p, held);
    case 'hammer': return hammer(p, strike);
    case 'tend': return tend(p);
    case 'pray': return pray(p, held);
    default: {
      const combat = FIGHTING.has(clip);
      const plantedWide = combat || clip === 'dig' || clip === 'chop';
      const base = standing(p,held,plantedWide ? 0.095 : 0.045);
      return activityAt(clip,p,plantedWide ? {...base,feet:{Left:planted(0.09,0.16),Right:planted(0.09,-0.16,0.42)}} : base,held);
    }
  }
}
