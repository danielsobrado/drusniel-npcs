import { clamp, lerp, smooth, type Vec3 } from '../vec';
import type { Side } from '../rig/Frame';
import { both, carrying, hanging, type FootAt, type Stance } from './Stance';

/** One way of going: how long a foot stands, how far it travels under the body, and how the body goes with it. */
export interface Gait {
  /** Share of the cycle a foot is on the ground. */
  readonly stance: number;
  /** Half the way a foot travels under the hip while it stands, in leg lengths. */
  readonly reach: number;
  readonly lift: number;
  readonly heelUp: number;
  readonly toeUp: number;
  /** Lowest and highest the hip is, below a straight leg. */
  readonly sink: number;
  readonly bob: number;
  readonly lean: number;
  readonly swing: number;
  readonly bend: number;
}

export const WALK: Gait = { stance: 0.61, reach: 0.4, lift: 0.075, heelUp: 0.72, toeUp: 0.3, sink: 0.045, bob: 0.02, lean: 0.045, swing: 0.4, bend: 0.24 };
export const RUN: Gait = { stance: 0.36, reach: 0.4, lift: 0.24, heelUp: 0.85, toeUp: 0.05, sink: 0.1, bob: 0.045, lean: 0.17, swing: 0.75, bend: 1.45 };

/** Ball and heel of the foot from the ankle, in leg lengths. */
export const BALL = { z: 0.13, y: -0.1 };
export const HEEL = { z: -0.07, y: -0.1 };

/** Where the ankle is when the foot turns about its ball, heel up, or about its heel, toes up. */
export function rolled(pitch: number): { z: number; y: number } {
  const pivot = pitch > 0 ? BALL : HEEL;
  const [c, s] = [Math.cos(pitch), Math.sin(pitch)];
  // The ankle from the pivot, turned: heel up takes what is above the ball forward.
  const [z, y] = [-pivot.z, -pivot.y];
  return { z: pivot.z + z * c + y * s, y: pivot.y + y * c - z * s };
}

/** How far ahead a foot in the air is. It leaves and lands with the speed of the ground, so that it neither drags nor stamps. */
export function swingZ(reach: number, stance: number, w: number): number {
  const slope = (-2 * reach * (1 - stance)) / stance;
  const [w2, w3] = [w * w, w * w * w];
  return -reach * (2 * w3 - 3 * w2 + 1) + slope * (w3 - 2 * w2 + w) + reach * (3 * w2 - 2 * w3) + slope * (w3 - w2);
}

function footAt(gait: Gait, phase: number, reach: number): FootAt {
  const p = phase - Math.floor(phase);
  if (p < gait.stance) {
    const u = p / gait.stance;
    const pitch = -gait.toeUp * smooth(0.2, 0, u) + gait.heelUp * smooth(0.5, 1, u) ** 1.3;
    const ankle = rolled(pitch);
    return { at: [0, ankle.y, reach * (1 - 2 * u) + ankle.z], pitch, out: 0.1 };
  }
  const w = (p - gait.stance) / (1 - gait.stance);
  const z = swingZ(reach, gait.stance, w);
  const pitch = lerp(gait.heelUp, -gait.toeUp, smooth(0, 0.92, w));
  const ankle = rolled(pitch);
  return { at: [0, ankle.y + gait.lift * Math.sin(Math.PI * w) ** 1.5 * lerp(1.25, 0.75, w), z + ankle.z], pitch, out: 0.1 };
}

/** The highest a hip can be with both feet where they are. */
function reachable(feet: readonly Vec3[]): number {
  return Math.min(...feet.map(([, y, z]) => y + Math.sqrt(Math.max(0.2, 0.994 ** 2 - z * z)) - 1));
}

export function goAt(gait: Gait, phase: number, stride: number, held: Readonly<Record<Side, boolean>>): Stance {
  const reach = gait.reach * stride;
  const feet = both((side) => footAt(gait, side === 'Left' ? phase : phase + 0.5, reach));
  const turn = phase * Math.PI * 2;
  const wave = Math.cos(turn);
  const running = gait.stance < 0.5;
  // Highest over the standing leg when walking, highest in the air when running.
  const middle = (phase * 2 - (running ? gait.stance : gait.stance) + 4) % 1;
  const rise = Math.cos(middle * Math.PI * 2) * (running ? -1 : 1);
  const wanted = -gait.sink + gait.bob * rise;
  const limit = running ? 0 : reachable([feet.Left.at, feet.Right.at]);
  const k = 0.02;
  const gap = Math.max(k - Math.abs(wanted - limit), 0) / k;
  const hipY = Math.min(wanted, limit) - gap * gap * k * 0.25;
  const side = Math.sin(turn - gait.stance * Math.PI + Math.PI / 2);
  const yaw = 0.1 * stride * wave;
  return {
    hip: [side * 0.022, hipY, 0],
    hipTurn: [gait.lean * 0.4, -yaw, -side * 0.035],
    chest: [gait.lean, yaw * 0.9, side * 0.02],
    head: [gait.lean * 0.15, 0, 0],
    feet,
    arms: both((name) => {
      const swing = name === 'Left' ? -wave : wave;
      if (held[name]) return carrying(swing * 0.03);
      const forward = 0.06 + swing * gait.swing * stride;
      return hanging(forward, running ? 0.12 : 0.07, gait.bend + clamp(swing) * 0.22, running ? 0.75 : 0.32);
    }),
    wind: (running ? 0.75 : 0.22) * stride + 0.05 * Math.sin(turn * 2)
  };
}
