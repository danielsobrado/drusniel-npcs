import { ellipsoid, join, paired, rod, type Field } from '../body/fields';
import { MeshDraft, type Weights, type Zone } from '../body/MeshDraft';
import { seedStream, type RandomStream } from '../random';
import type { NpcLevel } from '../rig/Rig';
import { add, along, clamp, conjugate, cross, dot, length, lerp, normalize, profile, rotate, scale, smooth, sub, type Vec3 } from '../vec';
import type { CreatureDna } from './CreatureDna';
import { buildCreatureFrame, type CreatureFrame } from './CreatureFrame';

const FINENESS: Readonly<Record<NpcLevel, number>> = { near: 1, middle: 0.5, far: 0.27 };

/** Squeezes a field sideways: `wide` below 1 makes what is round before it into something flat. */
const flat = (field: Field, wide: number): Field => (p) => field([p[0] / wide, p[1], p[2]]) * Math.min(1, wide);

const melt = (parts: readonly Field[], k: number): Field => (p) => {
  let near = parts[0]!(p);
  for (let i = 1; i < parts.length; i += 1) near = join(near, parts[i]!(p), k);
  return near;
};

export interface HideOptions {
  readonly zone: Zone;
  readonly cols: number;
  readonly rows: number;
  /** Which way the first column looks. */
  readonly facing: Vec3;
  /** Whether an end is drawn together to a point. */
  readonly closed?: readonly [start: boolean, end: boolean];
}

/** What is known of a place on the hide. */
export interface HidePoint {
  readonly p: Vec3;
  readonly v: number;
  /** 1 looks up, -1 down. */
  readonly up: number;
  readonly out: Vec3;
}

export interface HideLook {
  readonly w: Weights;
  readonly shade?: number;
  readonly edge?: number;
  readonly flush?: number;
}

/** One creature in the making. Its trunk, neck and legs are one surface: parts melt into one another where they meet. */
export class Beast {
  public readonly frame: CreatureFrame;
  public readonly draft: MeshDraft;
  /** The trunk with shoulders and haunches, then with the neck, and with the legs. */
  public readonly trunk: Field;
  public readonly neck: Field;
  public readonly legs: Field;
  public readonly skull: Field;
  private readonly fineness: number;

  public constructor(public readonly dna: CreatureDna, public readonly level: NpcLevel) {
    this.frame = buildCreatureFrame(dna);
    this.draft = new MeshDraft((name) => this.frame.rig.index(name));
    this.fineness = FINENESS[level];
    const { body } = dna;
    const { tall, deep, long, half, at, fourLegs, headLength } = this.frame;
    const flank = deep * body.belly;
    const stout = body.legs;
    const haunch = at('LeftThigh');
    const arms = fourLegs ? [paired(ellipsoid([half * 0.6, tall - deep * 0.46, long * 0.4], [half * 0.42, deep * 0.42, tall * 0.13]))] : [];
    this.trunk = melt([
      ellipsoid([0, tall - deep * 0.5, long * 0.24], [half, deep * 0.5, long * 0.34]),
      ellipsoid([0, tall - deep * 0.06 - flank * 0.5, -long * 0.08], [half * lerp(0.88, 1.04, clamp(body.belly)), flank * 0.5, long * 0.38]),
      ellipsoid([0, tall - deep * 0.38, -long * 0.38], [half * 0.86 * body.rump, deep * 0.38, long * 0.2]),
      ellipsoid([0, tall - deep * 0.18 + body.hump * 0.09 * tall, long * 0.3], [half * 0.5, deep * 0.2 + body.hump * 0.06 * tall, long * 0.24]),
      paired(ellipsoid([haunch[0] * 1.02, haunch[1] - deep * 0.06, haunch[2] + tall * 0.03], [half * 0.44, deep * 0.46, tall * 0.15 * body.rump])),
      ...arms
    ], tall * 0.085);
    const thick = deep * 0.33 * body.neckThick;
    const narrow = Math.min(thick * 0.9, headLength * 0.225 * (0.6 + body.neckThick * 0.4));
    const [low, high] = [at('Neck'), this.frame.onHead([0, -0.05, 0.02])];
    const throat = flat(rod(add(low, [0, -deep * 0.08, -long * 0.06]), high, thick, narrow), 0.82);
    this.neck = (p) => join(this.trunk(p), throat(p), tall * 0.1);
    const limb = (names: readonly string[], radii: readonly number[]): Field[] => names.slice(1).map((name, i) => paired(rod(at(names[i]!), at(name), radii[i]! * tall * stout, radii[i + 1]! * tall * stout)));
    const hoofed = dna.form.foot === 'hoof';
    const shank = hoofed ? 0.02 : 0.027;
    const parts = [
      ...limb(['LeftThigh', 'LeftShin', 'LeftHock', 'LeftHindPaw'], [0.1, 0.055, shank * 1.12, shank]),
      ...(fourLegs ? limb(['LeftUpperArm', 'LeftForeArm', 'LeftCarpus', 'LeftFrontPaw'], [0.075, 0.052, shank * 1.12, shank]) : [])
    ];
    const bones = melt(parts, tall * 0.03);
    this.legs = (p) => join(this.trunk(p), bones(p), tall * 0.05);
    this.skull = this.headField();
  }

  /** The head without its lower jaw, in head lengths: 0 at the nape, 1 along z at the nose. */
  private headField(): Field {
    const { body, form } = this.dna;
    const brain = 1 - body.muzzle;
    const s = body.snout;
    const heavy = form.foot === 'hoof' && form.horn !== 'spike' ? 0.86 : 1;
    const scaly = form.coat === 'scale';
    const root = 0.158 * s * heavy;
    return melt([
      ellipsoid([0, 0.005, brain * 0.5], [0.2 * heavy, 0.17, brain * 0.6]),
      flat(rod([0, -0.012, brain * 0.72], [0, -0.05, 0.93], root, 0.092 * s), 0.82),
      paired(ellipsoid([0.115 * heavy, -0.045, brain * 0.62], [0.075, 0.09, brain * 0.34])),
      paired(ellipsoid([0.1 * heavy, 0.1, brain * 0.86], [scaly ? 0.05 : 0.04, scaly ? 0.045 : 0.03, 0.09]))
    ], 0.07);
  }

  public get near(): boolean {
    return this.level === 'near';
  }

  public get far(): boolean {
    return this.level === 'far';
  }

  /** What covers the trunk, and what covers head and legs, which carry no wool. */
  public get coat(): Zone {
    return this.dna.form.coat === 'scale' ? 'scale' : 'fur';
  }

  public get shortCoat(): Zone {
    return this.dna.form.coat === 'wool' ? 'under' : this.coat;
  }

  /** How many quads a level spends where the nearest spends `full`. */
  public count(full: number, least = 3): number {
    return Math.max(least, Math.round(full * this.fineness));
  }

  public random(part: string): RandomStream {
    return seedStream(String(this.dna.seed), `beast.${part}`);
  }

  /** From metres to the head's own measure. */
  public toHead(p: Vec3): Vec3 {
    return scale(rotate(conjugate(this.frame.headTurn), sub(p, this.frame.at('Head'))), 1 / this.frame.headLength);
  }

  /** Out from a point inside to where a field ends, at most `most` metres. */
  public static cast(field: Field, from: Vec3, way: Vec3, most: number): Vec3 {
    let gone = 0;
    for (let i = 0; i < 26 && gone < most; i += 1) {
      const left = -field(along(from, way, gone));
      // A field of squashed balls promises too much here and there: what went too far comes back.
      if (Math.abs(left) < 0.0005) break;
      gone = Math.max(0, gone + left * 0.85);
    }
    return along(from, way, Math.min(most, gone));
  }

  /** A tube along `path` whose skin is where a field ends. */
  public hide({ zone, cols, rows, facing, closed = [false, false] }: HideOptions, field: (p: Vec3, v: number) => number, path: (v: number) => Vec3, most: (v: number) => number, look: (point: HidePoint) => HideLook): void {
    const columns = this.count(cols, 6);
    this.draft.grid({ zone, cols: columns, rows: this.count(rows, 4), closed: true }, (u, v) => {
      const c = path(v);
      const axis = normalize(sub(path(Math.min(1, v + 0.02)), path(Math.max(0, v - 0.02))));
      const side = normalize(cross(axis, facing));
      const front = cross(side, axis);
      const angle = u * Math.PI * 2;
      let out = add(scale(front, Math.cos(angle)), scale(side, Math.sin(angle)));
      // Rays lean outward toward a closed end until they run along the axis.
      const tilt = (closed[0] ? -smooth(0.16, 0, v) : 0) + (closed[1] ? smooth(0.84, 1, v) : 0);
      if (tilt !== 0) out = normalize(add(scale(out, Math.cos((tilt * Math.PI) / 2)), scale(axis, Math.sin((tilt * Math.PI) / 2))));
      const p = Beast.cast((q) => field(q, v), c, out, most(v));
      return { p, ...look({ p, v, up: dot(out, [0, 1, 0]), out }) };
    });
  }
}

/** A smooth way through points, by the share of its length. */
export function wayThrough(points: readonly Vec3[]): (v: number) => Vec3 {
  const lengths = [0];
  points.slice(1).forEach((point, i) => lengths.push(lengths[i]! + length(sub(point, points[i]!))));
  const all = lengths[lengths.length - 1]!;
  const at = profile(points.map((point, i) => [lengths[i]! / all, ...point]));
  return (v) => at(v) as unknown as Vec3;
}
