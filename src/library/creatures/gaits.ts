import { lerp, smooth } from '../vec';

export type Foot = 'LeftHind' | 'RightHind' | 'LeftFront' | 'RightFront';
export const FEET: readonly Foot[] = ['LeftHind', 'RightHind', 'LeftFront', 'RightFront'];

/** The order and the time in which feet are set down, as those who study animals write it: duty factor and phase of each. */
export interface CreatureGait {
  /** Share of a round a foot stands. */
  readonly duty: number;
  readonly phases: Readonly<Record<Foot, number>>;
  /** Half the way a foot travels under the body while it stands, in leg lengths. */
  readonly reach: number;
  readonly lift: number;
  /** How high and how often in a round the trunk goes up, and how far it rocks. */
  readonly bob: number;
  readonly beats: number;
  readonly rock: number;
  /** How much the back bends and stretches. */
  readonly flex: number;
  readonly sink: number;
}

export const GAITS = {
  walk: { duty: 0.64, phases: { LeftHind: 0, LeftFront: 0.25, RightHind: 0.5, RightFront: 0.75 }, reach: 0.27, lift: 0.11, bob: 0.008, beats: 2, rock: 0.012, flex: 0.015, sink: 0.03 },
  trot: { duty: 0.44, phases: { LeftHind: 0, RightFront: 0, RightHind: 0.5, LeftFront: 0.5 }, reach: 0.32, lift: 0.2, bob: 0.024, beats: 2, rock: 0.012, flex: 0.02, sink: 0.05 },
  gallop: { duty: 0.29, phases: { LeftHind: 0, RightHind: 0.1, LeftFront: 0.46, RightFront: 0.57 }, reach: 0.42, lift: 0.3, bob: 0.045, beats: 1, rock: 0.09, flex: 0.2, sink: 0.07 },
  stalk: { duty: 0.6, phases: { LeftHind: 0, RightHind: 0.5, LeftFront: 0, RightFront: 0.5 }, reach: 0.34, lift: 0.17, bob: 0.02, beats: 2, rock: 0.02, flex: 0, sink: 0.05 },
  stride: { duty: 0.38, phases: { LeftHind: 0, RightHind: 0.5, LeftFront: 0, RightFront: 0.5 }, reach: 0.42, lift: 0.34, bob: 0.045, beats: 2, rock: 0.02, flex: 0, sink: 0.09 }
} as const satisfies Readonly<Record<string, CreatureGait>>;

export interface PawAt {
  /** From where it rests, in leg lengths. */
  readonly y: number;
  readonly z: number;
  /** How far the shank above it leans forward, in radians: it folds back in the air. */
  readonly fold: number;
  /** Toes down. */
  readonly pitch: number;
}

export function pawAt({ duty, reach: natural, lift }: CreatureGait, phase: number, stride: number): PawAt {
  const p = phase - Math.floor(phase);
  const reach = natural * stride;
  if (p < duty) {
    const u = p / duty;
    const off = smooth(0.62, 1, u);
    return { y: 0, z: reach * (1 - 2 * u), fold: lerp(-0.22, 0.4, u) * Math.min(1, stride) + off * 0.18, pitch: off * 0.5 };
  }
  const w = (p - duty) / (1 - duty);
  // Leaves and lands with the speed of the ground.
  const slope = (-2 * reach * (1 - duty)) / duty;
  const [w2, w3] = [w * w, w * w * w];
  const z = -reach * (2 * w3 - 3 * w2 + 1) + slope * (w3 - 2 * w2 + w) + reach * (3 * w2 - 2 * w3) + slope * (w3 - w2);
  const air = Math.sin(Math.PI * w);
  return { y: lift * air ** 1.4 * lerp(1.2, 0.8, w), z, fold: lerp(0.58, -0.22, smooth(0.15, 0.95, w)) + air * 0.75, pitch: lerp(0.5, 0, smooth(0.5, 1, w)) + air * 0.8 };
}
