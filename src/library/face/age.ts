import { mix3, type Vec3 } from '../vec';
import type { Anatomy } from './Anatomy';
import { bone, egg, off, on, type Layer } from './parts';

/** What years and weight write into a face: folds from the nose and the mouth, bags, lines on the brow and by the eyes. */
export function creases({ eye, nose, mouth, brow, soft: { sag, fat } }: Anatomy, skin: (x: number, y: number) => Vec3): Layer[] {
  const depth = Math.min(1, sag + Math.max(0, fat) * 0.25);
  if (depth < 0.12) return [];
  const line = (from: readonly [number, number], to: readonly [number, number], deep: number, wide = 0.01, soft = 0.016): Layer[] => {
    const at = (t: number): Vec3 => {
      const [x, y] = mix3([...from, 0], [...to, 0], t);
      const p = skin(x, y);
      return [x, y, p[2] + wide - deep];
    };
    // No narrower than the mesh can follow, or a fold turns into teeth. In two halves, as the skin between its ends is round.
    return [off(bone(at(0), at(0.5), wide, wide), soft), off(bone(at(0.5), at(1), wide, wide * 0.6), soft)];
  };
  const [lip] = mouth.at;
  const [wing, round] = nose.wing;
  const { at: [ex, ey], radius: r, long } = eye;
  const list: Layer[] = [
    ...line([wing + round * 1.15, nose.tip[0] + 0.006], [mouth.half * 1.2 + 0.014, lip + 0.026], 0.019 * depth, 0.022, 0.03),
    ...(depth > 0.4 ? line([mouth.half * 1.14, lip - 0.02], [mouth.half * 1.3, lip - 0.075], 0.009 * (depth - 0.3), 0.014, 0.022) : [])
  ];
  if (sag > 0.25) {
    const under = skin(ex, ey - r * 1.32);
    list.push(on(egg([ex, under[1], under[2] - 0.008], [long * 0.78, r * 0.2, 0.014 + sag * 0.013]), 0.02));
    list.push(...line([ex - long * 0.55, ey - r * 1.62], [ex + long * 0.75, ey - r * 1.5], 0.007 * sag, 0.012, 0.02));
    const frown = brow.y + brow.thick * 1.5;
    for (const [i, up] of [0.035, 0.085].entries()) list.push(...line([0, frown + up], [0.135 - i * 0.012, frown + up + 0.006], 0.0125 * sag, 0.0095));
    list.push(...line([0.017, brow.y - brow.drop - 0.012], [0.02, brow.y + 0.03], 0.013 * sag, 0.007));
  }
  return list;
}
