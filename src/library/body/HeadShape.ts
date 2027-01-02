import art from '../../config/appearance.generated.json';
import type { FaceForm } from '../face/FaceForm';
import type { Appearance } from '../appearance';
import type { FaceShape } from '../catalog';
import type { Frame } from '../rig/Frame';
import { carve, ellipsoid, join, paired, rod, type Field } from './fields';
import { add, clamp, length, normalize, scale, smooth, sub, type Vec3 } from '../vec';

/** Where things are on a face, in heads: 0 is half way up, -0.5 the chin. */
export interface FaceMarks {
  readonly eyeX: number;
  readonly eyeY: number;
  readonly eyeRadius: number;
  readonly mouthY: number;
  readonly mouthHalf: number;
  readonly noseTip: Vec3;
}

/** A head modelled as a field of distances: skull, jaw, cheeks and nose melt into one another. */
export class HeadShape {
  public readonly marks: FaceMarks;
  /** Width against the middling face. */
  public readonly wide: number;
  private readonly field: Field;

  public constructor(public readonly frame: Frame, private readonly face: FaceShape, style?: Appearance, public readonly form?: FaceForm) {
    if (form) {
      const { eye, mouth, nose, skull } = form.anatomy;
      this.marks = { eyeX: eye.at[0], eyeY: eye.at[1], eyeRadius: eye.radius,
        mouthY: mouth.at[0], mouthHalf: mouth.half, noseTip: [0, ...nose.tip] };
      this.wide = skull.size[0] / 0.312;
      this.field = form.field;
      return;
    }
    const wide = 0.88 + face.width * 0.24;
    this.wide = wide;
    const [long = 0, broad = 0, depth = 0, volume = 0] = style?.factors ?? [];
    const amount = art.face.projection;
    const big = face.nose;
    const noseTip: Vec3 = [0, -0.115 - big * 0.035, 0.375 + big * 0.11 + depth * amount];
    const eyeX = 0.122 * wide + face.eyes * 0.012 + (style?.spacing ?? 0);
    const mouthY = -0.292;
    const mouthHalf = 0.066 + face.mouth * 0.052;
    this.marks = { eyeX, eyeY: 0.005, eyeRadius: 0.05 + face.eyes * 0.026, mouthY, mouthHalf, noseTip };

    const skull = ellipsoid([0, 0.13, -0.065], [0.312 * wide, 0.365, 0.385 + long * amount]);
    const front = ellipsoid([0, -0.06, 0.07], [0.268 * wide, 0.36 + long * 0.012, 0.272 + volume * 0.01]);
    const jaw = ellipsoid([0, -0.262, 0.05], [(0.186 + face.jaw * 0.085) * wide, 0.176 + face.jaw * 0.02, 0.245]);
    const chin = ellipsoid([0, -0.418 - face.chin * 0.02, 0.212 + face.chin * 0.06], [0.084 + face.jaw * 0.05, 0.07, 0.07]);
    const cheek = paired(ellipsoid([0.158 * wide + broad * 0.013, -0.075 - (style?.age ?? 0) * 0.017, 0.2], [0.075, 0.055, 0.07 + face.cheeks * 0.035]));
    const brow = ellipsoid([0, 0.085, 0.262 + face.brow * 0.05], [0.19 * wide, 0.042, 0.062]);
    const socket = paired(ellipsoid([eyeX, 0.002, 0.4 - depth * 0.009], [0.078, 0.052 + face.eyes * 0.014, 0.075]));
    const bridge = rod([0, 0.04, 0.312 + big * 0.012], [noseTip[0], noseTip[1], noseTip[2] - 0.03], 0.024, 0.031 + face.noseWidth * 0.022);
    const ball = ellipsoid([0, noseTip[1], noseTip[2] - 0.032], [0.032 + face.noseWidth * 0.024, 0.031, 0.036]);
    // Slants the underside of the nose, which a face seen from its middle could not show as an overhang.
    const base = rod([0, noseTip[1] - 0.008, noseTip[2] - 0.045], [0, mouthY + 0.085, 0.292], 0.022 + face.noseWidth * 0.012, 0.03 + face.noseWidth * 0.012);
    const wing = paired(ellipsoid([0.026 + face.noseWidth * 0.036, noseTip[1] - 0.012, noseTip[2] - 0.062], [0.021 + face.noseWidth * 0.014, 0.022, 0.032]));
    const muzzle = ellipsoid([0, mouthY + 0.01, 0.222], [0.135 + face.mouth * 0.03, 0.115, 0.095]);
    const full = 0.012 + face.lips * 0.013;
    const upper = ellipsoid([0, mouthY + full * 0.95, 0.318], [mouthHalf, full, 0.026 + full * 0.4]);
    const lower = ellipsoid([0, mouthY - full * 1.15, 0.311], [mouthHalf * 0.84, full * 1.2, 0.027 + full * 0.5]);
    const slit = ellipsoid([0, mouthY, 0.374], [mouthHalf * 1.02, 0.004, 0.038]);
    const ditch = ellipsoid([0, mouthY + 0.05, 0.362], [0.011, 0.02, 0.026]);
    const nostrils = paired(ellipsoid([0.025 + face.noseWidth * 0.022, noseTip[1] - 0.024, noseTip[2] - 0.048], [0.014, 0.018, 0.024]));
    const melt: readonly (readonly [Field, number])[] = [[front, 0.09], [jaw, 0.08], [chin, 0.1], [cheek, 0.085], [brow, 0.06], [muzzle, 0.1]];
    const details: readonly (readonly [Field, number])[] = [[bridge, 0.04], [ball, 0.02], [base, 0.025], [wing, 0.02], [upper, 0.014], [lower, 0.014]];
    this.field = (p) => {
      const d = carve(melt.reduce((sum, [part, k]) => join(sum, part(p), k), skull(p)), socket(p), 0.055);
      if (p[2] < 0.15) return d;
      const skin = carve(carve(details.reduce((sum, [part, k]) => join(sum, part(p), k), d), slit(p), 0.012), ditch(p), 0.03);
      return style ? carve(skin, nostrils(p), 0.006) : skin;
    };
  }

  /** Where a ray toward the middle of the head meets skin first, in heads. */
  public cast(direction: Vec3): Vec3 {
    if (this.form) return this.form.cast(direction);
    let r = 0.68;
    for (let i = 0; i < 48; i += 1) {
      const d = this.field(scale(direction, r));
      if (d < 0.0004) break;
      r -= d * 0.86;
    }
    return scale(direction, r);
  }

  /** The point of the face straight before (x, y), in heads. */
  public before(x: number, y: number): Vec3 {
    if (this.form) return this.form.before(x, y);
    let z = 0.75;
    for (let i = 0; i < 40; i += 1) {
      const d = this.field([x, y, z]);
      if (d < 0.0006) break;
      z -= d * 0.8;
      if (z < 0) return [x, y, 0];
    }
    return [x, y, z];
  }

  /** Metres from a point of the world to the skin. */
  public distance(world: Vec3): number {
    return this.field(this.local(world)) * this.frame.headHeight;
  }

  public normal(p: Vec3): Vec3 {
    if (this.form) return this.form.normal(p);
    const e = 0.004;
    const slope = (step: Vec3): number => this.field(add(p, step)) - this.field(sub(p, step));
    return normalize([slope([e, 0, 0]), slope([0, e, 0]), slope([0, 0, e])]);
  }

  public world(p: Vec3): Vec3 {
    return add(this.frame.headCentre, scale(p, this.frame.headHeight));
  }

  public local(world: Vec3): Vec3 {
    return scale(sub(world, this.frame.headCentre), 1 / this.frame.headHeight);
  }

  /** How red the skin is: lips most, then cheeks and the tip of the nose. */
  public flush(p: Vec3): number {
    const { mouthY, mouthHalf, noseTip } = this.marks;
    const full = 0.013 + this.face.lips * 0.014;
    const across = Math.abs(p[0]) / mouthHalf;
    const open = Math.sqrt(Math.max(0, 1 - across * across));
    const bow = 1 - 0.14 * Math.exp(-((across / 0.22) ** 2)) + 0.08 * Math.exp(-(((across - 0.35) / 0.22) ** 2));
    const dy = p[1] - mouthY;
    const lipH = (dy >= 0 ? full * 1.95 * bow : full * 2.05) * open + 0.0025;
    const lips = p[2] > 0.2 ? smooth(1.22, 0.72, Math.abs(dy) / lipH) * smooth(1.06, 0.88, across) * 0.92 : 0;
    const cheek = Math.exp(-(((Math.abs(p[0]) - 0.165 * this.wide) / 0.068) ** 2) - ((p[1] + 0.105) / 0.072) ** 2) * (p[2] > 0 ? 0.32 : 0);
    const nose = Math.exp(-((length(sub(p, noseTip)) / 0.055) ** 2)) * 0.28;
    return clamp(Math.max(lips, cheek + nose));
  }

  /** Light lost in the sockets, beside the nose, between the lips and under the jaw. */
  public shade(p: Vec3): number {
    const { eyeX, eyeY, mouthY, mouthHalf, noseTip } = this.marks;
    const ax = Math.abs(p[0]);
    const socket = Math.exp(-(((ax - eyeX) / 0.075) ** 2) - ((p[1] - (eyeY + 0.02)) / 0.044) ** 2) * (p[2] > 0 ? 0.28 : 0);
    const innerSocket = Math.exp(-(((ax - eyeX * 0.52) / 0.042) ** 2) - ((p[1] - (eyeY + 0.015)) / 0.042) ** 2) * (p[2] > 0.18 ? 0.14 : 0);
    const alar = Math.exp(-(((ax - 0.052) / 0.024) ** 2) - ((p[1] - (noseTip[1] - 0.01)) / 0.026) ** 2) * (p[2] > 0.22 ? 0.13 : 0);
    const dyM = p[1] - mouthY;
    const ms = ax / mouthHalf;
    const slit = p[2] > 0.2 ? Math.exp(-((dyM / 0.007) ** 2)) * smooth(1.08, 0.88, ms) * 0.54 : 0;
    const upperLip = p[2] > 0.2 && dyM > 0 ? smooth(0.024, 0.005, dyM) * smooth(1.02, 0.82, ms) * 0.13 : 0;
    const underLip = p[2] > 0.2 ? Math.exp(-(((dyM + 0.036) / 0.02) ** 2)) * smooth(0.92, 0.35, ms) * 0.14 : 0;
    const under = smooth(-0.4, -0.52, p[1]) * 0.5;
    const nostril = Math.exp(-((ax - 0.03) ** 2 + (p[1] - noseTip[1] + 0.036) ** 2) / 0.0004) * (p[2] > 0.3 ? 0.52 : 0);
    return 1 - Math.min(0.85, socket + innerSocket + alar + slit + upperLip + underLip + under + nostril);
  }
}
