import type { Figure } from '../body/Figure';
import { legRadius } from '../body/limbs';
import { ringAngle, ringPoint, type Ring, type Weights, type Zone } from '../body/MeshDraft';
import { panelOf } from './envelope';
import { panelFinish } from './panelFinish';
import art from '../../config/appearance.generated.json';
import { foldField } from './tailoring';
import { readGridPoint, settleSkirtGrid, skirtPin } from './drape';
import { melt, shareBones, sleeveNear, type Near } from './armhole';
import { along, cross, dot, mix3, normalize, sub, lerp, smooth, type Vec3 } from '../vec';

/** How the garment on the trunk is cut. */
export interface Cut {
  readonly zone: Zone;
  /** How far below the hip it ends, in leg lengths. Negative ends above it. */
  readonly hem: number;
  /** Shares of the trunk: where the collar is at the nape, and how much lower at the throat. */
  readonly top: number;
  readonly drop: number;
  /** Metres it stands off the body. */
  readonly ease: number;
  /** How much wider it gets on the way down. */
  readonly flare: number;
  /** Depth of its folds in metres. */
  readonly folds: number;
  /** Stitched ridges round the trunk, for padding. */
  readonly ridges?: number;
  /** How a surface of metal is made: 1 is rings, 0 plate. */
  readonly mail?: number;
  /** An opening down the front with a trimmed edge. */
  readonly open?: boolean;
}

const WAIST = 0.24;
/** Share of the trunk from which on a sleeve can be near. */
const SEWN = 0.5;

/** The outermost thing on the trunk. Belts, aprons, straps and cloaks lie on it. */
export class Cover {
  private readonly finish?:ReturnType<typeof panelFinish>;
  private readonly gap:number;
  private readonly drape?: ReturnType<typeof foldField>;
  private readonly leg: (v: number) => number;
  private readonly seed: number;
  /** The sleeves sewn to it, where they are of one piece with it. */
  private readonly sleeve?: (p: Vec3) => Near;

  public constructor(private readonly figure: Figure, public readonly cut: Cut, public readonly belted: boolean, public readonly sleeveEase?: number) {
    if (sleeveEase !== undefined && figure.dna.appearance && !figure.far) this.sleeve = sleeveNear(figure, sleeveEase);
    if (figure.dna.appearance && cut.folds > 0) this.drape = foldField(figure, cut, belted);
    this.gap=0;
    if (figure.dna.appearance?.revision===4) {
      this.finish=panelFinish(figure,cut);
      this.gap=panelOf(figure,cut).clearance;
    }
    this.leg = legRadius(figure);
    this.seed = figure.dna.seed * 23;
  }

  public y(share: number): number {
    return this.figure.torso.y(share);
  }

  /** Height of a point so many leg lengths below the hip. */
  public below(depth: number): number {
    return this.figure.frame.hipY - depth * this.figure.frame.legLength;
  }

  /** Leg lengths below the hip. */
  public depth(y: number): number {
    return (this.figure.frame.hipY - y) / this.figure.frame.legLength;
  }

  private ring(y: number, lift: number): Ring {
    const { torso, frame } = this.figure;
    const share = torso.share(y);
    const pinch = this.belted ? 0.75 * Math.exp(-(((share - WAIST) / 0.09) ** 2)) : 0;
    // The edge of the neck lies on the shoulders instead of standing off them.
    const settled = this.figure.dna.appearance ? lerp(0.2, 1, smooth(0, 0.06, this.cut.top - share)) : 1;
    const ease=this.cut.ease * frame.wide * (1 - pinch) * settled;
    const off = (this.finish?Math.max(this.gap,ease):ease) + lift;
    const body = torso.ring(Math.max(share, 0.02), off);
    const depth = Math.max(0, this.depth(y) + 0.02);
    const wide = 1 + this.cut.flare * depth;
    const legs = frame.hipX + this.leg(Math.min(1, depth)) + 0.014 * frame.wide + off;
    const side = lerp(body.side, Math.max(body.side, legs), smooth(0.2, 0, share)) * wide;
    // Thighs are what a skirt lies on, before and behind.
    const thigh = this.leg(Math.min(1, depth)) * 1.1 + 0.024 * frame.wide + off;
    const low = smooth(0.24, 0.02, share);
    const front = lerp(body.front, Math.max(body.front, thigh - body.c[2]), low);
    const back = lerp(body.back ?? body.front, Math.max(body.back ?? body.front, thigh + body.c[2]), low);
    return { ...body, c: [0, y, body.c[2]], side, front: front * (1 + this.cut.flare * depth * 1.35), back: back * (1 + this.cut.flare * depth * 1.25) };
  }

  private fold(y: number, angle: number): number {
    if (this.drape) {
      const quilting = this.cut.ridges && !this.figure.far ? 0.003 * this.figure.frame.wide * Math.abs(Math.sin(angle * this.cut.ridges / 2)) : 0;
      return this.drape(y, angle) + quilting;
    }
    if (this.figure.far) return 0;
    const depth = this.depth(y);
    const { folds, ridges } = this.cut;
    const { wide } = this.figure.frame;
    const hang = smooth(-0.12, 0.45, depth);
    const pleats = Math.sin(angle * 8 + this.seed + Math.sin(depth * 5 + this.seed) * 0.5) + 0.5 * Math.sin(angle * 13 - this.seed * 1.7);
    const pull = Math.sin(y * 52 + Math.sin(angle * 2 + this.seed) * 2.6) * 0.3 * smooth(0.2, -0.1, depth) * (0.4 + 0.6 * Math.abs(Math.sin(angle)));
    const quilt = ridges ? 0.0045 * wide * Math.abs(Math.sin((angle * ridges) / 2)) : 0;
    return folds * wide * (pleats * hang + pull) + quilt;
  }

  public at(y: number, angle: number, lift = 0): Vec3 {
    const p = this.bare(y, angle, lift);
    if (!this.sleeve || this.figure.torso.share(y) < SEWN) return p;
    // The collar keeps its own line.
    const open = smooth(0, 0.05, (this.collar(angle) - y) / (this.y(1) - this.y(0)));
    return open === 0 ? p : mix3(p, melt(this.figure, p, this.outward(y, angle), this.sleeve(p)), open);
  }

  private outward(y: number, angle: number): Vec3 {
    const across = sub(this.bare(y, angle + 0.03), this.bare(y, angle - 0.03));
    return normalize(cross(across, sub(this.bare(y + 0.004, angle), this.bare(y - 0.004, angle))));
  }

  /** The trunk of the garment without its sleeves as they see it. */
  public near(p: Vec3): Near {
    const { torso } = this.figure;
    const y = Math.min(p[1], this.y(this.cut.top));
    const ring = this.ring(y, 0);
    const angle = ringAngle(ring, p[2] - ring.c[2], p[0]);
    const n = this.outward(y, angle);
    return { d: dot(sub(p, this.bare(y, angle)), n), n, w: () => torso.yoke(torso.share(y), angle) };
  }

  private bare(y: number, angle: number, lift = 0): Vec3 {
    const ring = this.ring(y, lift);
    const share = Math.max(0.02, this.figure.torso.share(y));
    const swell = this.figure.torso.swell(angle, share);
    const fold=this.fold(y,angle);
    // Subtle cross-body strap indentation on soft tunics/robes when wearing a quiver or backpack.
    const { wear } = this.figure.dna;
    const strapped = !this.cut.mail && !this.cut.ridges && (wear.back === 'quiver' || wear.back === 'backpack');
    const strapIndent = strapped && share > 0.15 && share < 0.92
      ? -0.0045 * this.figure.frame.wide * Math.exp(-(((share - 0.54 - 0.26 * Math.sin(angle)) / 0.065) ** 2))
      : 0;
    const offset=(this.finish?Math.max(.001-this.gap,fold+this.finish(y,angle)):fold) + strapIndent;
    const [forward, side] = ringPoint(ring, angle, swell + offset);
    return [side, y, ring.c[2] + forward];
  }

  private readonly panels: ((y: number, angle: number) => number)[] = [];

  public addPanel(depth: (y: number, angle: number) => number): void {
    this.panels.push(depth);
  }

  public support(y: number, angle: number) {
    const point = this.at(y,angle);
    const tangent = normalize(sub(this.at(y,angle+0.02),this.at(y,angle-0.02)));
    const rise = sub(this.at(y+0.003,angle),this.at(y-0.003,angle));
    const normal = normalize(cross(tangent,rise));
    const thickness = this.panels.reduce((outer,depth) => Math.max(outer,depth(y,angle)),0);
    return { point, tangent, normal, thickness, weights:this.weights(y,angle) };
  }

  public onSurface(y: number, angle: number, lift: number, layered = false): Vec3 {
    if (!this.figure.dna.appearance) return this.at(y,angle,lift);
    const {point,normal,thickness} = this.support(y,angle);
    const distance = layered ? thickness + Math.max(lift,art.cloth.clearance,this.gap) : lift;
    return along(point,normal,distance);
  }

  public weights(y: number, angle: number): Weights {
    const { torso } = this.figure;
    const share = torso.share(y);
    if (share > 0.1) {
      const own = torso.yoke(share, angle);
      return this.sleeve && share >= SEWN ? shareBones(this.figure, own, this.sleeve(this.bare(y, angle))) : own;
    }
    if (this.figure.dna.body.form) return [['Hips', 1]];
    // A skirt goes with the thigh beside it, and before and behind with bones that follow whichever leg is out farthest.
    const loose = smooth(-0.06, 0.12, this.depth(y));
    const beside = Math.abs(Math.sin(angle)) ** 1.4;
    return [['Hips', 1 - loose], [Math.sin(angle) >= 0 ? 'LeftUpLeg' : 'RightUpLeg', loose * beside], [Math.cos(angle) >= 0 ? 'SkirtFront' : 'SkirtBack', loose * (1 - beside)]];
  }

  public shade(y: number, angle: number): number {
    const { torso } = this.figure;
    const fold = this.fold(y, angle) / (0.02 * this.figure.frame.wide);
    return torso.shade(torso.share(y), angle) * lerp(1, 0.86, smooth(0, 1, this.depth(y))) + Math.min(0, fold) * 0.4;
  }

  /** Where the collar is at an angle: lower at the throat, and a little where it comes over the shoulders, or its corners stand up there. */
  public collar(angle: number): number {
    const front = Math.max(0, Math.cos(angle)) ** 3;
    const corner = this.figure.dna.appearance ? 0.028 * Math.sin(angle) ** 2 : 0;
    return this.y(this.cut.top - this.cut.drop * front - corner);
  }
}

const FOLD = [[-0.012, 0.3], [-0.007, 0.8]] as const;

/** Draws a garment from its hem to its collar. Both ends fold in, so it has thickness. */
export function drawCover(figure: Figure, cover: Cover, from?: number): void {
  const { cut } = cover;
  const bottom = from ?? cover.below(cut.hem);
  const tall = cover.y(cut.top) - bottom;
  const rows = figure.count(Math.max(10, (tall / figure.frame.height) * 78), 5);
  const turned = figure.near ? FOLD.length : 0;
  const last = rows + turned * 2;
  const cols = figure.count(cut.ridges ? 56 : 48, 10);
  const wide = figure.frame.wide;
  const relax = !from && !figure.far && cut.hem > 0.25 && cut.folds > 0 && !cut.mail && !cut.ridges;
  const stride = cols + 1;
  const relaxed = relax ? new Float32Array((last + 1) * stride * 3) : undefined;
  if (relaxed) {
    const pin = new Float32Array(last + 1);
    const axisZ = new Float32Array(last + 1);
    const minRadius = new Float32Array((last + 1) * stride);
    const style = figure.dna.appearance;
    for (let row = 0; row <= last; row += 1) {
      const inside = row < turned ? FOLD[row] : row > last - turned ? FOLD[last - row] : undefined;
      const t = 1 - (1 - Math.min(1, Math.max(0, (row - turned) / rows))) ** 1.4;
      const yMid = lerp(bottom, cover.collar(0), t);
      const share = figure.torso.share(yMid);
      pin[row] = inside ? 1 : skirtPin(share);
      const cz = figure.torso.ring(Math.max(share, 0.02), 0).c[2];
      axisZ[row] = cz;
      for (let col = 0; col <= cols; col += 1) {
        const angle = (col / cols) * Math.PI * 2;
        const shift = style && cut.hem > 0 ? art.cloth.hemBias * wide *
          (style.bias * Math.sin(angle) + 0.5 * Math.cos(angle) + 0.7 * Math.sin(angle) ** 4) : 0;
        const y = lerp(bottom + shift, cover.collar(angle), t);
        const p = cover.at(y, angle, (inside?.[0] ?? 0) * wide);
        const idx = row * stride + col;
        relaxed[idx * 3] = p[0];
        relaxed[idx * 3 + 1] = p[1];
        relaxed[idx * 3 + 2] = p[2];
        // Never allow relaxation to pull the skirt inside its initial clearance envelope.
        minRadius[idx] = Math.hypot(p[0], p[2] - cz) * 0.96;
      }
    }
    settleSkirtGrid({ cols, rows: last, pin, minRadius, axisZ, pos: relaxed });
  }
  figure.draft.grid({ zone: cut.zone, cols, rows: last, closed: true }, (u, v) => {
    const row = Math.round(v * last);
    const col = Math.round(u * cols);
    const angle = u * Math.PI * 2;
    const inside = row < turned ? FOLD[row] : row > last - turned ? FOLD[last - row] : undefined;
    // Rows gather at the shoulders, where the body turns most.
    const t = 1 - (1 - Math.min(1, Math.max(0, (row - turned) / rows))) ** 1.4;
    const style = figure.dna.appearance;
    const shift = !from && style && cut.hem > 0 ? art.cloth.hemBias * wide *
      (style.bias*Math.sin(angle) + 0.5*Math.cos(angle) + 0.7*Math.sin(angle)**4) : 0;
    const y = lerp(bottom + shift, cover.collar(angle), t);
    const rim = Math.min(row - turned, last - turned - row) < (figure.near ? 2 : 1);
    const seam = cut.open === true && Math.abs(Math.sin(angle / 2)) < 0.05;
    const p = relaxed ? readGridPoint(relaxed, stride, row, col) : cover.at(y, angle, (inside?.[0] ?? 0) * wide);
    return {
      p, w: cover.weights(y, angle),
      shade: cover.shade(y, angle) * (inside?.[1] ?? 1), flush: cut.mail ?? 0, edge: rim || seam ? 1 : 0
    };
  });
}

/** A closed band round the trunk: a belt, a collar, a hat's ribbon has its own. */
export function band(figure: Figure, cover: Cover, zone: Zone, middle: number, tall: number, lift: number, edge = 0): void {
  const rows = figure.far ? 2 : 4;
  figure.draft.grid({ zone, cols: figure.count(40, 10), rows, closed: true }, (u, v) => {
    const angle = u * Math.PI * 2;
    const row = Math.round(v * rows);
    const inner = row === 0 || row === rows;
    const across = figure.far ? v : [0, 0, 0.5, 1, 1][row]!;
    const y = middle + (across - 0.5) * tall;
    // Flat along its height: it is as far out as the cover is anywhere under it.
    if (figure.dna.appearance) {
      const gap = inner ? 0 : lift;
      return { p:cover.onSurface(y,angle,gap,true), w:cover.weights(y,angle), shade:inner ? 0.4 : 0.95, edge };
    }
    const out = Math.max(...[0, 0.5, 1].map((k) => Math.hypot(...flat(cover.at(middle + (k - 0.5) * tall, angle)))));
    const p = cover.at(y, angle);
    const now = Math.hypot(...flat(p)) || 1;
    const k = (out + (inner ? -0.004 : lift)) / now;
    return { p: [p[0] * k, y, p[2] * k], w: cover.weights(middle, angle), shade: inner ? 0.4 : 0.95, edge };
  });
}

const flat = (p: Vec3): [number, number] => [p[0], p[2]];
