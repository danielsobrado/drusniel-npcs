import type { Field } from '../body/fields';
import { along, normalize, type Vec3 } from '../vec';
import { creases } from './age';
import type { Anatomy } from './Anatomy';
import { masses, skull, sockets, throat } from './bones';
import { globeOf, lids, mouth, nose, slitAt } from './features';
import { layered } from './parts';

/** Bones first, then what lies on them: a head and its neck as a field of distances, in heads. */
export class FaceForm {
  public readonly globe: Vec3;
  public field: Field;

  public constructor(public readonly anatomy: Anatomy, public readonly realistic = false, public readonly dialogue = false) {
    this.globe = globeOf(anatomy);
    const bones = layered(skull(anatomy), [...masses(anatomy), ...sockets(anatomy), ...throat(anatomy)]);
    const behind: Field = realistic ? p => {
      const x = (Math.abs(p[0])-0.82*anatomy.skull.size[0])/0.075;
      const y = (p[1]-anatomy.brow.y-0.045)/0.11;
      const z = (p[2]-anatomy.cheek.at[2]+0.1)/0.095;
      return bones(p)+0.009*(1-Math.max(0,anatomy.soft.fat))*Math.exp(-x*x-y*y-z*z);
    } : bones;
    const young = layered(behind, [...nose(anatomy), ...lids(anatomy), ...mouth(anatomy)]);
    // Nothing of the small parts reaches behind the cheeks.
    this.field = (p) => (p[2] < 0.1 ? behind(p) : young(p));
    // Creases lie on the skin, so there has to be one before.
    const old = creases(anatomy, (x, y) => this.before(x, y));
    if (old.length === 0) return;
    const lined = layered(young, old);
    this.field = (p) => (p[2] < 0.1 ? behind(p) : lined(p));
  }

  /** The slit of the mouth from the middle (0) to the corner (1). */
  public slit(s: number): Vec3 {
    return slitAt(this.anatomy, s);
  }

  /** Distance and slope from four places about a point. */
  private probe([x, y, z]: Vec3): readonly [distance: number, slope: Vec3] {
    const e = 0.0016;
    const { field } = this;
    const [a, b, c, d] = [field([x + e, y - e, z - e]), field([x - e, y - e, z + e]), field([x - e, y + e, z - e]), field([x + e, y + e, z + e])];
    return [(a + b + c + d) / 4, normalize([a - b - c + d, c - a - b + d, b - a - c + d])];
  }

  /** As `settle`, once, along a slope that is known. */
  public slide(p: Vec3, slope: Vec3): Vec3 {
    return along(p, slope, -Math.max(-0.06, Math.min(0.06, this.field(p))) * 0.95);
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
