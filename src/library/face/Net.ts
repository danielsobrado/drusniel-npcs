import { add, cross, dot, length, normalize, scale, sub, type Vec3 } from '../vec';

/** Points that share edges, some of them held where they are. */
export class Net {
  public readonly points: Vec3[] = [];
  public readonly triangles: number[] = [];
  private readonly held: boolean[] = [];
  /** The point across the middle, for those that only follow it. */
  private readonly twins: (number | undefined)[] = [];
  private readonly links: Set<number>[] = [];

  public point(p: Vec3, held = false): number {
    this.points.push(p);
    this.held.push(held);
    this.links.push(new Set());
    return this.points.length - 1;
  }

  /** `b` is `a` seen in a mirror, and always will be. A point on the middle is its own twin. */
  public pair(a: number, b: number): void {
    this.twins[b] = a;
    this.points[b] = this.reflected(a, a === b);
  }

  private reflected(a: number, middle: boolean): Vec3 {
    const [x, y, z] = this.points[a]!;
    return [middle ? 0 : -x, y, z];
  }

  public hold(id: number, p: Vec3): void {
    this.points[id] = p;
    this.held[id] = true;
  }

  public link(a: number, b: number): void {
    this.links[a]!.add(b);
    this.links[b]!.add(a);
  }

  public triangle(a: number, b: number, c: number): void {
    if (a !== b && b !== c && c !== a) this.triangles.push(a, b, c);
  }

  /** A four-sided face, cut along its shorter diagonal once the points lie still. */
  public readonly quads: (readonly [number, number, number, number])[] = [];

  public quad(a: number, b: number, c: number, d: number): void {
    this.quads.push([a, b, c, d]);
    this.link(a, b);
    this.link(b, c);
    this.link(c, d);
    this.link(d, a);
  }

  /** Evens out the spacing: points slide along the skin toward the middle of their neighbours. */
  public relax(rounds: number, settle: (p: Vec3, id: number, round: number) => Vec3): void {
    for (let round = 0; round < rounds; round += 1) {
      const next = this.points.map((p, i) => {
        const near = this.links[i]!;
        if (this.held[i] || near.size === 0 || (this.twins[i] ?? i) !== i) return p;
        let sum: Vec3 = [0, 0, 0];
        for (const j of near) sum = add(sum, this.points[j]!);
        return settle(add(scale(p, 0.4), scale(sum, 0.6 / near.size)), i, round);
      });
      next.forEach((p, i) => { this.points[i] = p; });
      this.twins.forEach((a, b) => { if (a !== undefined) this.points[b] = this.reflected(a, a === b); });
    }
  }

  /** Every point somewhere else. */
  public move(to: (p: Vec3, id: number) => Vec3): void {
    this.points.forEach((p, i) => { this.points[i] = to(p, i); });
  }

  /** The same points with some of the triangles. */
  public slice(from: number, to?: number): Net {
    const part = new Net();
    part.points.push(...this.points);
    part.triangles.push(...this.triangles.slice(from, to));
    return part;
  }

  public close(): void {
    const at = (i: number): Vec3 => this.points[i]!;
    for (const [a, b, c, d] of this.quads) {
      if (length(sub(at(a), at(c))) <= length(sub(at(b), at(d)))) {
        this.triangle(a, b, c);
        this.triangle(a, c, d);
      } else {
        this.triangle(a, b, d);
        this.triangle(b, c, d);
      }
    }
    this.quads.length = 0;
  }

  /** Normals weighted by area; never turned round, so a wrong winding shows. */
  public normals(): Vec3[] {
    const sums: Vec3[] = this.points.map(() => [0, 0, 0]);
    for (let i = 0; i < this.triangles.length; i += 3) {
      const [a, b, c] = [this.triangles[i]!, this.triangles[i + 1]!, this.triangles[i + 2]!];
      const n = cross(sub(this.points[b]!, this.points[a]!), sub(this.points[c]!, this.points[a]!));
      for (const k of [a, b, c]) sums[k] = add(sums[k]!, n);
    }
    return sums.map(normalize);
  }

  /** What a closed net holds. Below nothing, it is inside out. */
  public volume(): number {
    let sum = 0;
    for (let i = 0; i < this.triangles.length; i += 3) {
      const [a, b, c] = [this.points[this.triangles[i]!]!, this.points[this.triangles[i + 1]!]!, this.points[this.triangles[i + 2]!]!];
      sum += dot(a, cross(b, c)) / 6;
    }
    return sum;
  }

  /** The steepest turn between a triangle and the skin's own normal, as a cosine: below nothing, a cell is folded over. */
  public worstFacing(normal: (p: Vec3) => Vec3, from = 0, to = this.triangles.length): number {
    let worst = 1;
    for (let i = from; i < to; i += 3) {
      const [a, b, c] = [this.points[this.triangles[i]!]!, this.points[this.triangles[i + 1]!]!, this.points[this.triangles[i + 2]!]!];
      const n = cross(sub(b, a), sub(c, a));
      if (length(n) < 1e-9) continue;
      worst = Math.min(worst, dot(normalize(n), normal(scale(add(add(a, b), c), 1 / 3))));
    }
    return worst;
  }
}
