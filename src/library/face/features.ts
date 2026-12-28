import { add, lerp, type Vec3 } from '../vec';
import type { Anatomy } from './Anatomy';
import { bone, egg, off, on, type Layer } from './parts';

/** Middle of the eyeball on the side of positive x. */
export const globeOf = ({ eye: { at: [x, y, z], radius } }: Anatomy): Vec3 => [x, y, z - radius];

export function lids(anatomy: Anatomy): Layer[] {
  const { eye: { radius: r, open, tilt } } = anatomy;
  const [x, y, z] = globeOf(anatomy);
  const fold = (from: number, to: number): Layer => {
    const at = (s: number): Vec3 => [x + r * s, y + open + r * 0.36 * (1 - s * s * 0.8) + tilt * s, z + r * (1.13 - s * s * 0.42)];
    return off(bone(at(from), at(to), 0.0035, 0.0035), 0.014);
  };
  return [
    on(egg([x, y, z], [r * 1.38, r * 1.16, r * 1.13]), 0.022),
    fold(-0.95, -0.35), fold(-0.35, 0.3), fold(0.3, 1.05)
  ];
}

export function nose(anatomy: Anatomy): Layer[] {
  const { root: [ry, rz], tip: [ty, tz], hump, bridge, ball, wing: [wx, wr] } = anatomy.nose;
  const middle: Vec3 = [0, ry + (ty - ry) * 0.42, rz + (tz - rz) * 0.42 + hump - bridge];
  const lip = anatomy.mouth.at;
  // The wings sit between the lip and the tip, however far one stands before the other.
  const wz = lerp(lip[1] - 0.02, tz - ball, 0.35);
  return [
    on(bone([0, ry, rz - bridge], middle, bridge * 0.9, bridge), 0.035),
    on(bone(middle, [0, ty + 0.012, tz - ball], bridge, ball * 0.72), 0.03),
    // Its sides run out into the cheeks.
    on(bone([bridge * 0.35, ry - 0.06, rz - 0.04], [wx * 0.8, ty + 0.012, wz - 0.004], bridge * 0.85, wr * 0.9), 0.04),
    on(egg([0, ty, tz - ball], [ball * 0.98, ball * 0.86, ball]), 0.02),
    on(egg([wx, ty - 0.012, wz], [wr * 0.82, wr * 0.84, wr * 1.1]), 0.016),
    // From the wing to the tip, over the nostril.
    on(bone([wx * 0.92, ty - 0.008, wz], [ball * 0.55, ty - ball * 0.25, tz - ball * 1.05], wr * 0.62, ball * 0.52), 0.016),
    on(bone([0, ty - ball * 0.55, tz - ball * 1.25], [0, ty - ball * 1.05, lip[1] - 0.012], 0.013, ball * 0.45), 0.016),
    off(egg([wx + wr * 0.95, ty + 0.006, wz - ball * 0.25], [0.008, wr * 0.75, 0.02]), 0.018)
  ];
}

/** The slit from the middle (0) to the corner (1). */
export function slitAt({ mouth: { at: [y, z], half } }: Anatomy, s: number): Vec3 {
  return [half * s, y - 0.0045 * Math.exp(-((s / 0.24) ** 2)) + 0.003 * Math.exp(-(((s - 0.45) / 0.2) ** 2)) - 0.0095 * s ** 3, z - 0.004 - half * half * 3.1 * s * s];
}

export function mouth(anatomy: Anatomy): Layer[] {
  const { at: [y, z], upper, lower, bite, half, muzzle } = anatomy.mouth;
  const place = (s: number, y: number, z: number): Vec3 => add(slitAt(anatomy, s), [0, y, z]);
  const [u, l] = [upper * 0.5, lower * 0.5];
  return [
    // A lower jaw that bites before the upper carries its lip.
    ...(bite > 0 ? [on(egg([0, y - lower - 0.04, z - 0.15 + bite * 0.85], [muzzle * 0.86, 0.062, 0.14]), 0.03)] : []),
    on(bone(place(0.04, u * 0.9, -0.006), place(0.42, u * 0.95, -0.007), u, u * 0.92), 0.022),
    on(bone(place(0.42, u * 0.95, -0.007), place(0.97, 0.001, -0.016), u * 0.92, 0.004), 0.022),
    on(bone(place(0, -l * 1.05, -0.011 + bite), place(0.45, -l * 0.98, -0.012 + bite), l, l * 0.94), 0.022 + bite * 0.2),
    on(bone(place(0.45, -l * 0.98, -0.012 + bite), place(0.93, -0.004, -0.019 + bite * 0.4), l * 0.9, 0.003), 0.022 + bite * 0.2),
    off(bone(place(0, upper * 1.15, 0.014), place(0, upper * 1.1 + 0.05, 0.016), 0.006, 0.004), 0.014),
    // Under the lower lip, and at the corners.
    off(egg(place(0, -lower * 1.35 - 0.018, 0.02 + bite), [half * 0.62, 0.012, 0.02]), 0.03),
    off(egg(place(1.1, -0.004, 0.018), [0.014, 0.014, 0.014]), 0.035)
  ];
}
