import type { Figure } from '../body/Figure';
import { armRadius, armWeights } from '../body/limbs';
import type { Weights } from '../body/MeshDraft';
import { ARM_AXIS, jointOf, signOf, type Side } from '../rig/Frame';
import { add, along, clamp, dot, length, mix3, normalize, sub, type Vec3 } from '../vec';

/** Metres over which a sleeve and the trunk of a garment run into one another, for a middling breadth. */
const SPREAD = 0.075;

/** Signed metres from a surface, the way out of it, and the bones that move it there. */
export interface Near {
  readonly d: number;
  readonly n: Vec3;
  readonly w: () => Weights;
}

const shareOf = (d: number, spread: number): number => clamp(1 - Math.abs(d) / spread);

/** Moves a point of one surface out to where it melts into the other. Both come to the same line where they cross, so no seam is left. */
export function melt(figure: Figure, p: Vec3, out: Vec3, other: Near): Vec3 {
  const spread = SPREAD * figure.frame.wide;
  const h = shareOf(other.d, spread);
  if (h === 0) return p;
  const way = mix3(out, other.n, h / 2);
  return along(p, way, (h * h * spread) / 4 / Math.max(0.35, dot(way, way)));
}

/** Bones of a point of one surface near another: half of each where they cross, so that they stay together in every pose. */
export function shareBones(figure: Figure, own: Weights, other: Near): Weights {
  const half = shareOf(other.d, SPREAD * figure.frame.wide) / 2;
  if (half === 0) return own;
  const sum = new Map<string, number>();
  for (const [list, share] of [[own, 1 - half], [other.w(), half]] as const) for (const [bone, part] of list) sum.set(bone, (sum.get(bone) ?? 0) + part * share);
  return [...sum];
}

/** The most a cloth over the shoulders goes with an arm: less and it stands off one that hangs, more and it tears under one that is raised. */
const CARRIED = 0.85;

/** Bones of a point that lies over trunk and sleeve: mostly those of the one it is nearer to. */
export function overBones(figure: Figure, trunk: Weights, away: number, sleeve: Near): Weights {
  const arm = clamp(0.5 + (away - sleeve.d) / (2 * SPREAD * figure.frame.wide), 0, CARRIED);
  const sum = new Map<string, number>();
  for (const [list, share] of [[trunk, 1 - arm], [sleeve.w(), arm]] as const) if (share > 0) for (const [bone, part] of list) sum.set(bone, (sum.get(bone) ?? 0) + part * share);
  return [...sum];
}

/** The sleeve of a side as a surface, `ease` metres off the arm, for the trunk to run into. */
export function sleeveNear(figure: Figure, ease: number): (p: Vec3) => Near {
  const radii = { Left: armRadius(figure, 'Left'), Right: armRadius(figure, 'Right') };
  const { frame } = figure;
  return (p) => {
    const side: Side = p[0] * signOf('Left') >= 0 ? 'Left' : 'Right';
    const axis = ARM_AXIS[side];
    const joint = jointOf(frame, `${side}Arm`);
    const s = clamp(dot(sub(p, joint), axis) / frame.armLength, 0.02, 1);
    const away = sub(p, add(joint, [axis[0] * s * frame.armLength, axis[1] * s * frame.armLength, axis[2] * s * frame.armLength]));
    return { d: length(away) - radii[side](s) - ease, n: normalize(away), w: () => armWeights(side, s) };
  };
}
