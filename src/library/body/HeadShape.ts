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
    const wide = 0.82 + face.width * 0.38;
    this.wide = wide;
    const [long = 0, broad = 0, depth = 0, volume = 0] = style?.factors ?? [];
    const amount = art.face.projection;
    const big = face.nose;
    // Distinct face archetypes: compact/round/square vs. oval vs. long/angular, plus varied nose profiles.
    const faceLong = (face.chin - 0.5) * 0.065 - (face.width - 0.5) * 0.075;
    const noseDroop = (big - 0.48) * 0.044;
    const noseHump = Math.max(0, big - 0.46) * 0.024 + (face.brow - 0.5) * 0.008;
    const noseTip: Vec3 = [0, -0.108 - big * 0.036 - noseDroop * 0.35 - faceLong * 0.25, 0.365 + big * 0.13 + depth * amount];
    const eyeX = 0.114 * wide + face.eyes * 0.02 + (face.width - 0.5) * 0.014 + (style?.spacing ?? 0);
    const mouthY = -0.282 - faceLong * 0.55;
    const mouthHalf = 0.068 + face.mouth * 0.056;
    this.marks = { eyeX, eyeY: 0.005, eyeRadius: 0.048 + face.eyes * 0.028, mouthY, mouthHalf, noseTip };

    const chinY = -0.398 - faceLong - face.chin * 0.026;
    const chinZ = 0.205 + face.chin * 0.088;
    const chinW = 0.078 + face.jaw * 0.085;
    const gonialX = (0.14 + face.jaw * 0.115) * wide;
    const gonialY = -0.268 - faceLong * 0.7;
    const skull = ellipsoid([0, 0.132, -0.065 - (face.brow - 0.5) * 0.02], [0.312 * wide, 0.358 + faceLong * 0.25, 0.385 + long * amount]);
    const front = ellipsoid([0, -0.055 - faceLong * 0.3, 0.07], [0.266 * wide, 0.352 + faceLong * 0.5 + long * 0.012, 0.274 + volume * 0.01]);
    const jaw = ellipsoid([0, -0.252 - faceLong * 0.65, 0.055 + (face.jaw - 0.5) * 0.035], [(0.175 + face.jaw * 0.125) * wide, 0.172 + face.jaw * 0.028, 0.248 + (face.jaw - 0.5) * 0.028]);
    // Anatomical mandible running from the jaw corner forward into the chin: square on heavy jaws, oval/heart on slender ones.
    const mandible = paired(rod([gonialX, gonialY, 0.05], [chinW * 0.82, chinY + 0.024, chinZ - 0.02], 0.052 + face.jaw * 0.036, 0.046 + face.jaw * 0.032));
    const chin = ellipsoid([0, chinY, chinZ], [chinW, 0.068 + face.chin * 0.014, 0.072 + face.chin * 0.016]);
    const cheek = paired(ellipsoid([0.156 * wide + broad * 0.013 + (face.cheeks - 0.5) * 0.022, -0.07 + (face.cheeks - 0.5) * 0.02 - (style?.age ?? 0) * 0.017, 0.2 + (face.cheeks - 0.5) * 0.024], [0.074 + face.cheeks * 0.018, 0.054 + face.cheeks * 0.01, 0.07 + face.cheeks * 0.042]));
    const brow = ellipsoid([0, 0.083 - (face.brow - 0.5) * 0.02, 0.246 + face.brow * 0.092], [0.196 * wide, 0.038 + face.brow * 0.018, 0.058 + face.brow * 0.022]);
    const socket = paired(ellipsoid([eyeX, 0.002, 0.398 + (face.brow - 0.5) * 0.018 - depth * 0.009], [0.08, 0.054 + face.eyes * 0.014, 0.078]));
    const midBridge: Vec3 = [0, 0.04 + (noseTip[1] - 0.04) * 0.44, 0.312 + big * 0.014 + (noseTip[2] - 0.03 - (0.312 + big * 0.014)) * 0.44 + Math.max(0, noseHump)];
    const bridgeUpper = rod([0, 0.042, 0.308 + big * 0.014], midBridge, 0.02 + face.noseWidth * 0.014, 0.023 + face.noseWidth * 0.022);
    const bridgeLower = rod(midBridge, [noseTip[0], noseTip[1], noseTip[2] - 0.03], 0.023 + face.noseWidth * 0.022, 0.026 + face.noseWidth * 0.034);
    const ball = ellipsoid([0, noseTip[1], noseTip[2] - 0.032], [0.026 + face.noseWidth * 0.038, 0.028 + big * 0.009, 0.035 + big * 0.008]);
    // Slants the underside of the nose, which a face seen from its middle could not show as an overhang.
    const base = rod([0, noseTip[1] - 0.008, noseTip[2] - 0.045], [0, mouthY + 0.085, 0.292], 0.02 + face.noseWidth * 0.018, 0.028 + face.noseWidth * 0.018);
    const wing = paired(ellipsoid([0.022 + face.noseWidth * 0.05, noseTip[1] - 0.012, noseTip[2] - 0.062], [0.019 + face.noseWidth * 0.022, 0.022 + face.noseWidth * 0.006, 0.032]));
    const muzzle = ellipsoid([0, mouthY + 0.01, 0.224], [0.138 + face.mouth * 0.034, 0.115, 0.096]);
    const full = 0.015 + face.lips * 0.015;
    const upper = ellipsoid([0, mouthY + full * 0.88, 0.324], [mouthHalf * 0.98, full * 1.04, 0.03 + full * 0.55]);
    const lower = ellipsoid([0, mouthY - full * 1.08, 0.318], [mouthHalf * 0.86, full * 1.28, 0.032 + full * 0.62]);
    const slit = ellipsoid([0, mouthY, 0.376], [mouthHalf * 1.02, 0.0045, 0.036]);
    const corners = paired(ellipsoid([mouthHalf * 1.02, mouthY - 0.004, 0.348], [0.016, 0.013, 0.022]));
    const ditch = ellipsoid([0, mouthY + 0.052, 0.362], [0.012, 0.022, 0.026]);
    const nostrils = paired(ellipsoid([0.025 + face.noseWidth * 0.022, noseTip[1] - 0.024, noseTip[2] - 0.048], [0.014, 0.018, 0.024]));
    const melt: readonly (readonly [Field, number])[] = [[front, 0.09], [jaw, 0.08], [mandible, 0.075], [chin, 0.09], [cheek, 0.082], [brow, 0.058], [muzzle, 0.1]];
    const details: readonly (readonly [Field, number])[] = [[bridgeUpper, 0.036], [bridgeLower, 0.034], [ball, 0.02], [base, 0.025], [wing, 0.02], [upper, 0.016], [lower, 0.016]];
    this.field = (p) => {
      const d = carve(melt.reduce((sum, [part, k]) => join(sum, part(p), k), skull(p)), socket(p), 0.055);
      if (p[2] < 0.15) return d;
      const skin = carve(carve(carve(details.reduce((sum, [part, k]) => join(sum, part(p), k), d), slit(p), 0.011), corners(p), 0.018), ditch(p), 0.028);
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
    const full = 0.015 + this.face.lips * 0.015;
    const across = Math.abs(p[0]) / mouthHalf;
    const open = Math.sqrt(Math.max(0, 1 - across * across));
    const bow = 1 - 0.16 * Math.exp(-((across / 0.22) ** 2)) + 0.1 * Math.exp(-(((across - 0.34) / 0.22) ** 2));
    const dy = p[1] - mouthY;
    const lipH = (dy >= 0 ? full * 2.05 * bow : full * 2.25) * open + 0.003;
    const lips = p[2] > 0.2 ? smooth(1.22, 0.65, Math.abs(dy) / lipH) * smooth(1.06, 0.85, across) * 0.96 : 0;
    const cheek = Math.exp(-(((Math.abs(p[0]) - 0.165 * this.wide) / 0.068) ** 2) - ((p[1] + 0.105) / 0.072) ** 2) * (p[2] > 0 ? 0.32 : 0);
    const nose = Math.exp(-((length(sub(p, noseTip)) / 0.055) ** 2)) * 0.28;
    return clamp(Math.max(lips, cheek + nose));
  }

  /** Light lost in the sockets, beside the nose, between the lips and under the jaw. */
  public shade(p: Vec3): number {
    const { eyeX, eyeY, mouthY, mouthHalf, noseTip } = this.marks;
    const ax = Math.abs(p[0]);
    const socket = Math.exp(-(((ax - eyeX) / 0.082) ** 2) - ((p[1] - (eyeY + 0.024)) / 0.05) ** 2) * (p[2] > 0 ? 0.37 : 0);
    const innerSocket = Math.exp(-(((ax - eyeX * 0.5) / 0.046) ** 2) - ((p[1] - (eyeY + 0.018)) / 0.046) ** 2) * (p[2] > 0.18 ? 0.22 : 0);
    const browUnder = Math.exp(-(((ax - eyeX * 0.96) / 0.098) ** 2) - ((p[1] - (eyeY + 0.06)) / 0.028) ** 2) * (p[2] > 0.18 ? 0.19 : 0);
    const cheekHollow = Math.exp(-(((ax - 0.195 * this.wide) / 0.068) ** 2) - ((p[1] + 0.195) / 0.072) ** 2) * (p[2] > 0.05 ? 0.1 : 0);
    const alar = Math.exp(-(((ax - 0.052) / 0.025) ** 2) - ((p[1] - (noseTip[1] - 0.01)) / 0.028) ** 2) * (p[2] > 0.22 ? 0.16 : 0);
    const dyM = p[1] - mouthY;
    const ms = ax / mouthHalf;
    const slit = p[2] > 0.2 ? Math.exp(-((dyM / 0.0068) ** 2)) * smooth(1.06, 0.85, ms) * 0.52 : 0;
    const upperLip = p[2] > 0.2 && dyM > 0 ? smooth(0.03, 0.006, dyM) * smooth(1.02, 0.78, ms) * 0.2 : 0;
    const underLip = p[2] > 0.2 ? Math.exp(-(((dyM + 0.042) / 0.022) ** 2)) * smooth(0.92, 0.3, ms) * 0.2 : 0;
    const mouthCorner = p[2] > 0.22 ? Math.exp(-(((ax - mouthHalf * 1.0) / 0.018) ** 2 + ((dyM + 0.004) / 0.015) ** 2)) * 0.22 : 0;
    const under = smooth(-0.4, -0.52, p[1]) * 0.52;
    const nostril = Math.exp(-((ax - 0.03) ** 2 + (p[1] - noseTip[1] + 0.036) ** 2) / 0.0004) * (p[2] > 0.3 ? 0.54 : 0);
    return 1 - Math.min(0.85, socket + innerSocket + browUnder + cheekHollow + alar + slit + upperLip + underLip + mouthCorner + under + nostril);
  }
}
