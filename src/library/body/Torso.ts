import type { NpcDna } from '../NpcDna';
import type { Frame } from '../rig/Frame';
import { clamp, lerp, profile, smooth, type Vec3 } from '../vec';
import { ringPoint, type Ring, type Weights } from './MeshDraft';

const SQUARE = 2.35;

/** Shares of two bones that meet at `at`, over a stretch of `width`. */
export function between(value: number, at: number, width: number, below: string, above: string): Weights {
  const share = smooth(at - width, at + width, value);
  return [[below, 1 - share], [above, share]];
}

/** The trunk as a function: how far out it is at every height and angle. Clothes are cut from the same function, so they fit. */
export class Torso {
  private readonly slices: (share: number) => number[];
  private readonly bust: number;
  private readonly belly: number;

  public constructor(private readonly frame: Frame, private readonly dna: NpcDna) {
    const { build, muscle, feminine, hips, chest, belly, heavy = 0 } = dna.body;
    const w = frame.wide;
    const fat = Math.max(0, build);
    const lean = Math.max(0, -build);
    const waist = 1 - feminine * 0.13 + fat * 0.26 - lean * 0.09 + heavy * 0.28;
    const rib = 1 - feminine * 0.09 + muscle * 0.07 + fat * 0.1 - lean * 0.08 + heavy * 0.1;
    const hip = hips * (1 + fat * 0.16 - lean * 0.07 - heavy * 0.11);
    const neck = dna.body.neck * w;
    const s = Math.min(1.1, dna.body.shoulders);
    // Share of the trunk, half width, front, back, how far forward its middle is.
    this.slices = profile([
      [-0.16, 0.098 * w * hip, 0.066 * w, 0.074 * w, -0.002 * w],
      [-0.06, 0.148 * w * hip, 0.088 * w * hip, 0.108 * w * hip, -0.004 * w],
      [0.06, 0.163 * w * hip, 0.094 * w * hip, 0.112 * w * hip, -0.004 * w],
      [0.2, 0.152 * w * hip, 0.093 * w * waist, 0.095 * w * hip, 0],
      [0.4, 0.131 * w * waist, 0.091 * w * waist, 0.078 * w * waist, 0.002 * w],
      [0.6, 0.15 * w * rib, 0.107 * w * rib, 0.09 * w * rib, 0],
      [0.77, 0.168 * w * rib * s, 0.114 * w * (rib + chest * 0.08), 0.1 * w * rib, -0.004 * w],
      [0.86, 0.17 * w * rib * s, 0.1 * w * rib, 0.1 * w * rib, -0.01 * w],
      // The slope from the shoulder to the neck, broader on the strong.
      [0.93, 0.144 * w * s, 0.075 * w, 0.085 * w, -0.016 * w],
      [0.98, (0.096 + muscle * 0.012) * w * s, 0.063 * neck, 0.072 * neck, -0.015 * w],
      [1.04, 0.066 * neck, 0.058 * neck, 0.062 * neck, -0.009 * w],
      [1.1, 0.057 * neck, 0.056 * neck, 0.058 * neck, -0.004 * w]
    ]);
    this.bust = feminine * (0.02 + chest * 0.03) * w;
    this.belly = belly * 0.085 * w;
  }

  public y(share: number): number {
    return this.frame.hipY + this.frame.torso * share;
  }

  public share(y: number): number {
    return (y - this.frame.hipY) / this.frame.torso;
  }

  /** The slice at a height, `lift` metres outside the body. */
  public ring(share: number, lift = 0): Ring {
    const [side, front, back, z] = this.slices(share) as [number, number, number, number];
    return { c: [0, this.y(share), z], front: front + lift, back: back + lift, side: side + lift, square: SQUARE, w: this.weights(share) };
  }

  /** Bust, belly, chest and shoulder blades, which no ellipse has. */
  public swell(angle: number, share: number): number {
    const off = Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle)));
    const bust = this.bust * Math.exp(-(((off - 0.52) / 0.34) ** 2)) * Math.exp(-(((share - 0.7) / 0.095) ** 2));
    const belly = this.belly * Math.exp(-((off / 0.95) ** 2)) * Math.exp(-(((share - 0.27) / 0.2) ** 2));
    const { muscle, feminine } = this.dna.body;
    const pectoral = 0.012 * this.frame.wide * muscle * (1 - feminine * 0.7) * Math.exp(-(((off - 0.55) / 0.35) ** 2)) * smooth(0.64, 0.71, share) * (1 - smooth(0.78, 0.88, share));
    const blade = 0.007 * this.frame.wide * Math.exp(-(((off - 2.55) / 0.35) ** 2)) * Math.exp(-(((share - 0.76) / 0.1) ** 2));
    const clavicle = this.dna.appearance ? 0.005*this.frame.wide * Math.exp(-(((share - 0.895 + 0.024*Math.sin(off*3))/0.029)**2)) * smooth(1.48,0.9,off) : 0;
    return bust + belly + pectoral + blade + clavicle;
  }

  /** A point of the trunk, `lift` metres off it. */
  public at(share: number, angle: number, lift = 0): Vec3 {
    const ring = this.ring(share, lift);
    const [forward, side] = ringPoint(ring, angle, this.swell(angle, share));
    return [side, ring.c[1], ring.c[2] + forward];
  }

  public weights(share: number): Weights {
    if (share < 0.24) return between(share, 0.15, 0.13, 'Hips', 'Spine');
    if (share < 0.46) return between(share, 0.38, 0.12, 'Spine', 'Spine1');
    if (share < 0.8) return between(share, 0.6, 0.12, 'Spine1', 'Spine2');
    return between(share, 0.99, 0.05, 'Spine2', 'Neck');
  }

  /** Weights that give the shoulders some of the arm's movement. */
  public yoke(share: number, angle: number): Weights {
    const { torso } = this.frame;
    const side = Math.sin(angle);
    const pull = smooth(0.7, 0.92, share) * smooth(0.45, 0.95, Math.abs(side)) * (torso > 0 ? 0.55 : 0);
    if (pull < 0.01) return this.weights(share);
    const own = this.weights(share);
    return [...own.map(([bone, part]) => [bone, part * (1 - pull)] as const), [side > 0 ? 'LeftShoulder' : 'RightShoulder', pull]];
  }

  /** How much light reaches the trunk under the arms and the chin. */
  public shade(share: number, angle: number): number {
    const armpit = Math.exp(-(((share - 0.74) / 0.12) ** 2)) * smooth(0.7, 1, Math.abs(Math.sin(angle)));
    const throat = smooth(0.93, 1.04, share) * clamp(Math.cos(angle)) * 0.35;
    return lerp(1, 0.55, armpit) - throat;
  }
}
