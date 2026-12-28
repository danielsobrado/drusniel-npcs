import { lerp } from '../vec';
import type { FaceForm } from './FaceForm';

const STEPS = 60;
/** How far round the back teeth stand. */
const ROUND = 1.2;
const DEEP = 0.175;
/** How thick the lips and cheeks before them are at least. */
const UNDER = 0.012;

/** The curve teeth stand on, in the upper or the lower jaw: half an ellipse behind the lips. */
export class Arch {
  /** Where the teeth of both jaws meet. */
  public readonly bite: number;
  /** From the middle to the last tooth. */
  public long = 0;
  private wide: number;
  private front: number;
  private lengths: readonly number[] = [];

  public constructor(form: FaceForm, public readonly lower: boolean) {
    const [, y, z] = form.slit(0);
    const { muzzle, bite } = form.anatomy.mouth;
    this.bite = y - 0.004;
    this.wide = muzzle * 1.18;
    // Upper teeth close before the lower ones, but for whoever bites the other way.
    this.front = z - 0.029 + (lower ? (bite > 0.02 ? bite * 0.8 : -0.011) : 0);
    this.measure();
    this.fit(form);
  }

  /** Narrower, or farther back, until gums and their pocket lie under the skin of this face. */
  private fit({ field }: FaceForm): void {
    const way = this.lower ? -1 : 1;
    for (let tries = 0; tries < 24; tries += 1) {
      let [worst, where] = [-UNDER, -1];
      for (let s = 0; s <= 1; s += 0.125) for (const up of [0.02, 0.05, 0.085]) {
        const [x, z] = this.wall(s, 0.022);
        const d = field([x, this.bite + up * way, z]);
        if (d > worst) [worst, where] = [d, s];
      }
      if (where < 0) return;
      if (where < 0.4) this.front -= 0.005;
      else this.wide *= 0.965;
      this.measure();
    }
  }

  private measure(): void {
    const lengths = [0];
    for (let i = 1; i <= STEPS; i += 1) {
      const [a, b] = [this.round(((i - 1) / STEPS) * ROUND), this.round((i / STEPS) * ROUND)];
      lengths.push(lengths[i - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1]));
    }
    this.lengths = lengths;
    this.long = lengths[STEPS]!;
  }

  private round(angle: number): readonly [x: number, z: number] {
    return [Math.sin(angle) * this.wide, this.front - (1 - Math.cos(angle)) * DEEP];
  }

  /** The place `along` the arch from its middle, in heads, and which way is out of the mouth there. */
  public at(along: number): { readonly x: number; readonly z: number; readonly out: readonly [x: number, z: number] } {
    const far = Math.min(this.long, Math.abs(along));
    let i = 1;
    while (i < STEPS && this.lengths[i]! < far) i += 1;
    const t = (far - this.lengths[i - 1]!) / (this.lengths[i]! - this.lengths[i - 1]!);
    const angle = (lerp(i - 1, i, t) / STEPS) * ROUND;
    const [x, z] = this.round(angle);
    const [nx, nz] = [Math.sin(angle) * DEEP, Math.cos(angle) * this.wide];
    const size = Math.hypot(nx, nz);
    const sign = Math.sign(along) || 1;
    return { x: x * sign, z, out: [(nx / size) * sign, nz / size] };
  }

  /** The walls of the mouth, a little outside the teeth: `s` from the middle (0) to the back of the jaw (1). */
  public wall(s: number, off: number): readonly [x: number, z: number] {
    const { x, z, out } = this.at(s * this.long);
    return [x + out[0] * off, z + out[1] * off];
  }
}
