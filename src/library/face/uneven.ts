import type { Vec3 } from '../vec';
import type { Anatomy } from './Anatomy';

const bump = (value: number, middle: number, reach: number): number => Math.exp(-(((value - middle) / reach) ** 2));

/**
 * No face is the same on both sides. Bones and eyes are; what lies on them is moved a little: a corner of the mouth, the
 * tip of the nose, a brow, the flesh of the jaw. It moves whatever is there, so that tusks and nostrils go with their skin.
 */
export function unevenness({ uneven, mouth, nose, brow, eye }: Anatomy): ((p: Vec3) => Vec3) | undefined {
  if (Object.values(uneven).every((amount) => amount === 0)) return undefined;
  return ([x, y, z]) => {
    if (z <= 0) return [x, y, z];
    const front = Math.min(1, z / 0.15);
    // From one side to the other without a step in the middle.
    const side = Math.tanh(x / 0.045);
    const eyes = Math.hypot(Math.abs(x) - eye.at[0], (y - eye.at[1]) * 1.3);
    const free = Math.min(1, Math.max(0, (eyes - eye.radius) / 0.03));
    const across = uneven.nose * bump(y, nose.tip[0], 0.06) * bump(x, 0, 0.075) + uneven.jaw * bump(y, -0.27, 0.14) * Math.min(1, Math.abs(x) / 0.15);
    const up = uneven.mouth * side * bump(y, mouth.at[0], 0.06) * bump(Math.abs(x), mouth.half * 0.9, 0.09) + uneven.brow * side * bump(y, brow.y + 0.02, 0.035);
    return [x + across * front * free, y + up * front * free, z];
  };
}
