import { carve, join, type Field } from '../body/fields';
import { add, along, lerp, normalize, smooth, type Vec3 } from '../vec';
import type { Anatomy } from './Anatomy';
import { bone, egg } from './parts';

type Layer = readonly [part: Field, soft: number, taken?: boolean];

const layered = (first: Field, layers: readonly Layer[]): Field => (p) => {
  let d = first(p);
  for (const [part, soft, taken] of layers) d = taken ? carve(d, part(p), soft) : join(d, part(p), soft);
  return d;
};

/** Bones first, then what lies on them: a head and its neck as a field of distances, in heads. */
export class FaceForm {
  public readonly field: Field;
  /** Middle of the eyeball on the side of positive x. */
  public readonly globe: Vec3;

  public constructor(public readonly anatomy: Anatomy) {
    const { eye } = anatomy;
    this.globe = [eye.at[0], eye.at[1], eye.at[2] - eye.radius];
    const bones = layered(this.skull(), [...this.masses(), ...this.sockets()]);
    const front = layered(bones, [...this.nose(), ...this.lids(), ...this.mouth()]);
    // Nothing of the small parts reaches behind the cheeks.
    this.field = (p) => (p[2] < 0.1 ? bones(p) : front(p));
  }

  private skull(): Field {
    const { size, at: [y, z], flat } = this.anatomy.skull;
    const dome = egg([0, y, z], size);
    return flat === 0 ? dome : (p) => dome([p[0], p[1], p[2] + flat * Math.max(0, (p[1] - 0.1) / 0.3) * smooth(-0.1, 0.3, p[2])]);
  }

  private masses(): Layer[] {
    const { skull: { size: [wide] }, cheek, brow, mouth, jaw, neck } = this.anatomy;
    const [cx, cy, cz] = cheek.at;
    const [jx, jy, jz] = jaw.corner;
    const [chinX, chinY, chinZ] = jaw.chin;
    return [
      [egg([0, -0.1, 0.11], [cx + 0.03, 0.32, 0.235]), 0.09],
      // The jaw: up to its hinge, and forward to the chin.
      [bone([jx, jy, jz], [wide * 0.76, -0.06, 0], jaw.thick, jaw.thick * 0.8), 0.1],
      // The chewing muscle and the cheek fill what lies between the bones.
      [bone([wide * 0.74, -0.08, 0.1], [jx * 0.96, jy + 0.03, jz + 0.07], 0.062, jaw.thick * 0.95), 0.1],
      [egg([cx * (0.96 - cheek.hollow * 0.24), (cy + jy) / 2, cz - 0.07], [0.082, 0.125, 0.1 - cheek.hollow * 0.04]), 0.09],
      [bone([jx, jy, jz], [chinX, chinY + 0.012, chinZ - jaw.big * 0.5], jaw.thick, jaw.big * 0.9), 0.075],
      [egg([0, chinY, chinZ], [chinX + jaw.big * 0.5, jaw.big * 0.95, jaw.big]), 0.06],
      [egg([0, mouth.at[0] + 0.01, mouth.at[1] - 0.155], [mouth.muzzle, 0.125, 0.14]), 0.085],
      [egg([cx * 0.985, cy, cz], [cheek.thick * 1.25, cheek.thick, cheek.thick]), 0.075],
      [bone([cx, cy + 0.01, cz - 0.03], [wide * 0.8, -0.045, 0.03], cheek.thick * 0.7, 0.03), 0.09],
      [egg([(cx + jx) / 2 + 0.1 - cheek.hollow * 0.032, (cy + jy) / 2, (cz + jz) / 2 + 0.07], [0.05, 0.08, 0.1]), 0.1, true],
      [egg([wide + 0.05, 0.12, 0.19], [0.05, 0.12, 0.11]), 0.11, true],
      [bone([0.045, brow.y - brow.drop, brow.z - brow.thick * 0.5], [0.15, brow.y + 0.012, brow.z - brow.thick * 0.5 - 0.035], brow.thick, brow.thick * 0.92), 0.05],
      [bone([0.15, brow.y + 0.012, brow.z - brow.thick * 0.5 - 0.035], [0.232, brow.y - 0.032, brow.z - 0.145], brow.thick * 0.92, brow.thick * 0.6), 0.075],
      [bone([0, -0.24, -0.075], [0, -1, -0.13], neck[0] * 0.88, neck[0]), 0.1],
      // The cord from behind the ear to the pit of the throat, and the voice box.
      [bone([wide * 0.62, -0.1, -0.09], [0.05, -0.86, neck[1] - 0.16], 0.036, 0.028), 0.06],
      [egg([0, -0.665, neck[1] - 0.14], [0.045, 0.075, 0.05]), 0.09]
    ];
  }

  private sockets(): Layer[] {
    const { eye: { at: [x, y, z], radius: r } } = this.anatomy;
    return [
      [egg([x - 0.004, y - 0.004, z + 0.028], [r * 1.42, r * 1.02, r * 1.05]), 0.055, true],
      // Deepest beside the root of the nose.
      [egg([x * 0.52, y + 0.004, z + 0.028], [r * 0.5, r * 0.75, r * 0.62]), 0.035, true]
    ];
  }

  private lids(): Layer[] {
    const { eye: { radius: r, open, tilt } } = this.anatomy;
    const [x, y, z] = this.globe;
    const fold = (from: number, to: number): Layer => {
      const at = (s: number): Vec3 => [x + r * s, y + open + r * 0.36 * (1 - s * s * 0.8) + tilt * s, z + r * (1.13 - s * s * 0.42)];
      return [bone(at(from), at(to), 0.0035, 0.0035), 0.014, true];
    };
    return [
      [egg([x, y, z], [r * 1.38, r * 1.16, r * 1.13]), 0.022],
      fold(-0.95, -0.35), fold(-0.35, 0.3), fold(0.3, 1.05)
    ];
  }

  private nose(): Layer[] {
    const { root: [ry, rz], tip: [ty, tz], hump, bridge, ball, wing: [wx, wr] } = this.anatomy.nose;
    const middle: Vec3 = [0, ry + (ty - ry) * 0.42, rz + (tz - rz) * 0.42 + hump - bridge];
    const lip = this.anatomy.mouth.at;
    // The wings sit between the lip and the tip, however far one stands before the other.
    const wz = lerp(lip[1] - 0.02, tz - ball, 0.35);
    return [
      [bone([0, ry, rz - bridge], middle, bridge * 0.9, bridge), 0.035],
      [bone(middle, [0, ty + 0.012, tz - ball], bridge, ball * 0.72), 0.03],
      // Its sides run out into the cheeks.
      [bone([bridge * 0.35, ry - 0.06, rz - 0.04], [wx * 0.8, ty + 0.012, wz - 0.004], bridge * 0.85, wr * 0.9), 0.04],
      [egg([0, ty, tz - ball], [ball * 0.98, ball * 0.86, ball]), 0.02],
      [egg([wx, ty - 0.012, wz], [wr * 0.82, wr * 0.84, wr * 1.1]), 0.016],
      // From the wing to the tip, over the nostril.
      [bone([wx * 0.92, ty - 0.008, wz], [ball * 0.55, ty - ball * 0.25, tz - ball * 1.05], wr * 0.62, ball * 0.52), 0.016],
      [bone([0, ty - ball * 0.55, tz - ball * 1.25], [0, ty - 0.04, lip[1] - 0.012], 0.013, 0.017), 0.016],
      [egg([wx + wr * 0.95, ty + 0.006, wz - ball * 0.25], [0.008, wr * 0.75, 0.02]), 0.018, true]
    ];
  }

  /** The slit from the middle (0) to the corner (1). */
  public slit(s: number): Vec3 {
    const { at: [y, z], half } = this.anatomy.mouth;
    return [half * s, y - 0.0045 * Math.exp(-((s / 0.24) ** 2)) + 0.003 * Math.exp(-(((s - 0.45) / 0.2) ** 2)) - 0.005 * s ** 3, z - 0.004 - half * half * 3.1 * s * s];
  }

  private mouth(): Layer[] {
    const { upper, lower, bite, half } = this.anatomy.mouth;
    const on = (s: number, y: number, z: number): Vec3 => add(this.slit(s), [0, y, z]);
    const [u, l] = [upper * 0.5, lower * 0.5];
    return [
      [bone(on(0.04, u * 0.9, -0.006), on(0.42, u * 0.95, -0.007), u, u * 0.92), 0.022],
      [bone(on(0.42, u * 0.95, -0.007), on(0.97, 0.001, -0.016), u * 0.92, 0.004), 0.022],
      [bone(on(0, -l * 1.05, -0.011 + bite), on(0.45, -l * 0.98, -0.012 + bite), l, l * 0.94), 0.022 + bite * 0.5],
      [bone(on(0.45, -l * 0.98, -0.012 + bite), on(0.97, -0.002, -0.018 + bite * 0.4), l * 0.94, 0.004), 0.022 + bite * 0.5],
      [bone(on(0, upper * 1.15, 0.014), on(0, upper * 1.1 + 0.05, 0.016), 0.006, 0.004), 0.014, true],
      // Under the lower lip, and at the corners.
      [egg(on(0, -lower * 1.35 - 0.018, 0.02 + bite), [half * 0.62, 0.012, 0.02]), 0.03, true],
      [egg(on(1.1, -0.004, 0.018), [0.014, 0.014, 0.014]), 0.035, true]
    ];
  }

  /** Distance and slope from four places about a point. */
  private probe([x, y, z]: Vec3): readonly [distance: number, slope: Vec3] {
    const e = 0.0016;
    const { field } = this;
    const [a, b, c, d] = [field([x + e, y - e, z - e]), field([x - e, y - e, z + e]), field([x - e, y + e, z - e]), field([x + e, y + e, z + e])];
    return [(a + b + c + d) / 4, normalize([a - b - c + d, c - a - b + d, b - a - c + d])];
  }

  public normal(p: Vec3): Vec3 {
    return this.probe(p)[1];
  }

  /** The skin near a point, found down the slope of the field, so that it also reaches the sides of a nose. */
  public settle(p: Vec3, steps = 3): Vec3 {
    let at = p;
    for (let i = 0; i < steps; i += 1) {
      const [d, slope] = this.probe(at);
      at = along(at, slope, -Math.max(-0.06, Math.min(0.06, d)) * 0.95);
      if (Math.abs(d) < 0.0004) break;
    }
    return at;
  }

  /** The skin toward `direction` from the middle of the head, or from another place inside it. */
  public cast(direction: Vec3, from: Vec3 = [0, 0, 0]): Vec3 {
    let r = 0.8;
    for (let i = 0; i < 40; i += 1) {
      const d = this.field(along(from, direction, r));
      if (d < 0.0005) break;
      r -= d * 0.8;
    }
    return along(from, direction, r);
  }

  /** The skin straight before (x, y). */
  public before(x: number, y: number): Vec3 {
    let z = 0.75;
    for (let i = 0; i < 48 && z > 0; i += 1) {
      const d = this.field([x, y, z]);
      if (d < 0.0004) break;
      z -= d * 0.8;
    }
    return [x, y, z];
  }
}
