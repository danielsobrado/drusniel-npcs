import { profile, smooth, type Vec3 } from '../vec';

/** Height of the hairline round the head, from the brow to the nape, in heads. */
const LINE = profile([[0, 0.292], [0.5, 0.285], [0.85, 0.2], [1.12, 0.09], [1.4, 0.0], [1.7, -0.03], [1.95, -0.14], [2.4, -0.27], [Math.PI, -0.29]]);

/** 1 where hair grows on a head, 0 on the face. `up` moves the line. */
export function scalpMask(p: Vec3, up = 0): number {
  const turn = Math.abs(Math.atan2(p[0], p[2] - 0.02));
  const line = LINE(turn)[0]! + up * smooth(1.6, 0.4, turn);
  return smooth(line - 0.022, line + 0.03, p[1]);
}

/** 1 where a beard grows: jaw, chin and round the mouth. */
export function beardMask(p: Vec3): number {
  const turn = Math.abs(Math.atan2(p[0], p[2] - 0.02));
  const top = profile([[0, -0.21], [0.32, -0.215], [0.6, -0.235], [0.95, -0.15], [1.25, 0.02], [1.45, 0.05]])(turn)[0]!;
  const lips = smooth(0.13, 0.09, Math.abs(p[0])) * smooth(0.055, 0.03, Math.abs(p[1] + 0.292));
  return smooth(top + 0.02, top - 0.025, p[1]) * smooth(1.6, 1.4, turn) * (1 - lips);
}
