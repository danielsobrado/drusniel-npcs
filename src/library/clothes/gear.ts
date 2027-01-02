import art from '../../config/appearance.generated.json';
import type { Figure } from '../body/Figure';
import type { Weights, Zone } from '../body/MeshDraft';
import type { NpcWear } from '../catalog';
import { type Side } from '../rig/Frame';
import { heldSpace, holdOf, toolScale, HAMMER, AXE, FORK_TIP } from '../rig/hold';
import { along, lerp, normalize, scale, smooth, type Vec3 } from '../vec';
import { lump, rod, type LumpOptions } from './shapes';

/** Things in a hand, drawn as they are when carried: the grip is the origin, up is up, and forward is where the person looks. */
class Held {
  private readonly space;
  private readonly w: Weights;
  /** Size of tools: people have them made to their hands. */
  public readonly k: number;

  public constructor(private readonly figure: Figure, side: Side) {
    this.space = heldSpace(figure.frame, side, holdOf(side === 'Left' ? figure.dna.wear.left : figure.dna.wear.right));
    this.w = [[`${side}Hand`, 1]];
    this.k = toolScale(figure.frame,figure.dna.body.hands);
  }

  public board(): void {
    if (this.figure.dna.appearance && this.figure.near) {
      this.rod('wood',[[0,-0.063,0],[0,0.063,0]],art.grip.shield);
      for (const sign of [-1,1]) this.rod('metal',[[0,sign*0.06,0],[0.043,sign*0.068,0]],0.009);
      this.rod('leather',[[0.047,-0.069,-0.18],[-0.056,-0.048,-0.18],[-0.056,0.052,-0.18],[0.047,0.069,-0.18]],0.014,{rows:8,flat:0.36});
    }
    this.figure.draft.role = 'shield';
  }

  public get plain(): boolean {
    return this.figure.far;
  }

  public rod(zone: Zone, path: readonly Vec3[], radius: number | ((v: number) => number), options: { cols?: number; rows?: number; flat?: number; facing?: Vec3 } = {}): void {
    const { k } = this;
    rod(this.figure, zone, path.map((p) => this.space.at([p[0] * k, p[1] * k, p[2] * k])), (v) => (typeof radius === 'number' ? radius : radius(v)) * k, this.w, { ...options, facing: this.space.way(options.facing ?? [0, 0, 1]) });
  }

  public lump({ c, up = [0, 1, 0], facing = [0, 0, 1], half, ...rest }: Omit<LumpOptions, 'w'>): void {
    const { k } = this;
    lump(this.figure, { ...rest, c: this.space.at([c[0] * k, c[1] * k, c[2] * k]), up: this.space.way(normalize(up)), facing: this.space.way(normalize(facing)), half: [half[0] * k, half[1] * k, half[2] * k], w: this.w });
  }

  /** Metres from the grip down to the ground when carried, so that a staff stands on it. */
  public ground(height: number): number {
    return (this.figure.frame.height * height) / this.k;
  }
}

const POLE = art.grip.pole;
const LOW = 0.56;

const RIGHT: Readonly<Record<NpcWear['right'], (held: Held) => void>> = {
  none: () => undefined,
  staff: (held) => {
    const low = held.ground(LOW);
    held.rod('wood', [[0, -low, 0], [0.004, -0.3, 0.004], [0, 0.2, 0], [0.006, 0.66, -0.004], [0.03, 0.78, 0], [0.012, 0.88, 0]], (v) => POLE * (1 + 0.12 * Math.sin(v * 17)) * (1 + smooth(0.85, 1, v) * 0.5), { rows: 14 });
    held.lump({ zone: 'glow', c: [0.0, 0.85, 0.0], half: [0.03, 0.04, 0.03], square: 2, cols: 10, rows: 4 });
    held.lump({ zone: 'metal', c: [0.006, 0.66, -0.004], half: [0.022, 0.03, 0.022], square: 2, cols: 10, rows: 2, ends: 'flat' });
  },
  spear: (held) => {
    const low = held.ground(LOW);
    held.rod('wood', [[0, -low, 0], [0, 0.95, 0]], POLE * 0.92, { rows: 3 });
    held.lump({ zone: 'metal', c: [0, 1.09, 0], half: [0.036, 0.15, 0.009], square: 2, cols: 8, rows: 8, form: (v) => (v < 0.3 ? lerp(0.45, 1, v / 0.3) : lerp(1, 0.06, (v - 0.3) / 0.7)) });
    held.lump({ zone: 'leather', c: [0, 0.93, 0], half: [0.02, 0.05, 0.02], square: 2, cols: 8, rows: 2 });
  },
  crook: (held) => {
    const low = held.ground(LOW);
    const bend = Array.from({ length: 11 }, (_, i): Vec3 => {
      const turn = (i / 10) * 4.1;
      return [0, 0.78 + Math.sin(turn) * 0.095, 0.095 - Math.cos(turn) * 0.095 * (1 - i * 0.02)];
    });
    held.rod('wood', [[0, -low, 0], [0, -low / 2, 0.004], [0, 0.2, 0], [0, 0.5, -0.003], ...bend], (v) => POLE * (1 - v * 0.15), { rows: 26, facing: [1, 0, 0] });
  },
  cane: (held) => {
    const low = held.ground(0.5);
    held.rod('wood', [[0, -low, 0], [0.004, -low / 2, 0.003], [0, 0.02, 0], [0, 0.05, 0.015], [0, 0.055, 0.055], [0, 0.035, 0.085]], (v) => POLE * lerp(0.75, 1.05, v), { rows: 12, facing: [1, 0, 0] });
  },
  fork: (held) => {
    const low = held.ground(LOW);
    held.rod('wood', [[0, -low + 0.02, 0], [0, 0.6, 0]], POLE, { rows: 4 });
    for (const x of [-0.07, 0, 0.07]) held.rod('metal', [[0, 0.6, 0], [x * 0.9, 0.66, 0.0], [x, 0.76, 0.012], [x, FORK_TIP[1], FORK_TIP[2]]], (v) => 0.0075 * (1 - v * 0.55), { cols: 5, rows: 5 });
  },
  hammer: (held) => {
    held.rod('wood', [scale(HAMMER.shaft,-0.1),scale(HAMMER.shaft,0.25)], (v) => HAMMER.radius * lerp(1.1, 0.9, v), { rows: 3 });
    held.lump({ zone: 'metal', c: HAMMER.centre, up: HAMMER.axis, facing: [1, 0, 0], half: [0.03, HAMMER.reach, 0.03], square: 5, cols: 16, rows: 3, ends: 'flat' });
  },
  axe: (held) => {
    held.rod('wood', [[0, -0.16, -0.065], [0, 0.4, 0.16]], (v) => POLE * lerp(1.1, 0.95, v), { rows: 4 });
    held.lump({ zone: 'metal', c: AXE.centre, up: AXE.axis, facing: [0, 0.93, 0.37], half: [0.013, AXE.reach, 0.05], square: 3, cols: 12, rows: 6, form: (v) => lerp(0.62, 1.5, v * v) });
  },
  knife: (held) => {
    const along = (at: number): Vec3 => scale(HAMMER.shaft, at);
    held.rod('leather', [along(-0.06), along(0.055)], art.grip.knife, { rows: 3 });
    held.lump({ zone: 'metal', c: along(0.062), up: HAMMER.shaft, facing: [0, -0.4, 1], half: [0.012, 0.007, 0.036], square: 3, cols: 10, rows: 2, ends: 'flat' });
    held.lump({ zone: 'metal', c: along(0.185), up: HAMMER.shaft, facing: [0, -0.4, 1], half: [0.0045, 0.125, 0.02], square: 2, cols: 8, rows: 8, form: (v) => (v < 0.62 ? 1 : lerp(1, 0.08, ((v - 0.62) / 0.38) ** 1.5)) });
  },
  pick: (held) => {
    held.rod('wood', [[0, -0.2, -0.08], [0, 0.45, 0.18]], (v) => art.grip.pick * lerp(1.05, 0.95, v), { rows: 4 });
    held.rod('metal', [[0, 0.27, 0.4], [0, 0.4, 0.29], [0, 0.445, 0.18], [0, 0.46, 0.05], [0, 0.42, -0.09]], (v) => 0.021 * Math.sin(Math.PI * (0.06 + v * 0.88)), { rows: 10, cols: 8, facing: [1, 0, 0] });
  }
};

const LEFT: Readonly<Record<NpcWear['left'], (held: Held) => void>> = {
  none: () => undefined,
  book: (held) => {
    // Lies on the forearm, its spine toward the elbow.
    held.lump({ zone: 'leather', c: [-0.05, 0.03, 0.02], up: [0, 0.15, 1], facing: [0.25, 1, 0], half: [0.085, 0.115, 0.026], square: 9, cols: 20, rows: 2, ends: 'flat' });
    held.lump({ zone: 'linen', c: [-0.056, 0.03, 0.022], up: [0, 0.15, 1], facing: [0.25, 1, 0], half: [0.084, 0.108, 0.02], square: 9, cols: 20, rows: 2, ends: 'round' });
    if (!held.plain) held.lump({ zone: 'metal', c: [-0.056, 0.058, 0.024], up: [0, 0.15, 1], facing: [0.25, 1, 0], half: [0.028, 0.034, 0.004], square: 2, cols: 10, rows: 2 });
  },
  basket: (held) => {
    held.lump({ zone: 'straw', c: [0, -0.27, 0.0], up: [0, 1, 0], half: [0.17, 0.085, 0.125], square: 2.6, cols: 26, rows: 9, ends: 'flat', form: (v) => 0.8 + v * 0.24 + 0.018 * Math.sin(v * 38), edge: 0 });
    held.rod('straw', Array.from({ length: 11 }, (_, i): Vec3 => [-Math.cos((i / 10) * Math.PI) * 0.168, -0.2 + Math.sin((i / 10) * Math.PI) * 0.2, 0]), art.grip.basket, { cols: 6, rows: 12, facing: [0, 0, 1] });
    if (held.plain) return;
    for (const [x, z, zone] of [[-0.07, -0.04, 'trim'], [-0.03, 0.045, 'main'], [0.05, -0.03, 'trim'], [0.085, 0.04, 'second']] as const) held.lump({ zone, c: [x, -0.185, z], half: [0.045, 0.04, 0.045], square: 2, cols: 12, rows: 4 });
  },
  shield: (held) => {
    // On the outer side of the forearm: a round board with a boss.
    held.board();
    const out: Vec3 = [1, 0.05, 0.12];
    const c: Vec3 = [0.055, 0.0, -0.1];
    held.lump({ zone: 'main', c, up: out, facing: [0, 1, 0], half: [0.285, 0.011, 0.285], square: 2, cols: 32, rows: 1, ends: 'flat', edge: 0 });
    held.lump({ zone: 'metal', c: along(c, normalize(out), 0.012), up: out, facing: [0, 1, 0], half: [0.066, 0.036, 0.066], square: 2, cols: 16, rows: 3 });
    held.rod('metal', Array.from({ length: 25 }, (_, i): Vec3 => {
      const turn = (i / 24) * Math.PI * 2;
      const side = normalize([-0.12, 0, 1]);
      return [c[0] + side[0] * Math.sin(turn) * 0.285, c[1] + Math.cos(turn) * 0.285, c[2] + side[2] * Math.sin(turn) * 0.285];
    }), 0.0125, { cols: 6, rows: 24, facing: [1, 0, 0] });
  },
  lantern: (held) => {
    held.rod('metal', Array.from({ length: 9 }, (_, i): Vec3 => [-Math.cos((i / 8) * Math.PI) * 0.06, -0.075 + Math.sin((i / 8) * Math.PI) * 0.075, 0]), art.grip.lantern, { cols: 5, rows: 8, facing: [0, 0, 1] });
    held.lump({ zone: 'metal', c: [0, -0.088, 0], half: [0.055, 0.02, 0.055], square: 3, cols: 12, rows: 3, form: (v) => 1 - v * 0.65, ends: 'flat' });
    held.lump({ zone: 'glow', c: [0, -0.16, 0], half: [0.034, 0.052, 0.034], square: 2.4, cols: 10, rows: 3 });
    held.lump({ zone: 'metal', c: [0, -0.222, 0], half: [0.055, 0.013, 0.055], square: 3, cols: 12, rows: 1, ends: 'flat' });
    if (!held.plain) for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]] as const) held.rod('metal', [[x * 0.038, -0.1, z * 0.038], [x * 0.038, -0.215, z * 0.038]], 0.0045, { cols: 4, rows: 1 });
  }
};

export function buildGear(figure: Figure): void {
  const { right, left } = figure.dna.wear;
  if (right !== 'none') RIGHT[right](new Held(figure, 'Right'));
  if (left !== 'none') LEFT[left](new Held(figure, 'Left'));
}
