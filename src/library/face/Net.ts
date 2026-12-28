import { add, cross, dot, length, normalize, scale, sub, type Vec3 } from '../vec';

/** Points that share edges, some of them held where they are. */
export class Net {
  /** Unwrapped coordinates in head heights. A negative V marks a polar centre. */
  public layout: { u: number; v: number; period: number; island: number }[] = [];
  public collar: (number | undefined)[] = [];
  /** Alternate chart for triangles entirely on the other side of a shared rim. */
  public reverse: (readonly [number, number] | undefined)[] = [];
  public readonly points: Vec3[] = [];
  public readonly triangles: number[] = [];
  private readonly held: boolean[] = [];
  /** The point across the middle, for those that only follow it. */
  private readonly twins: (number | undefined)[] = [];
  private readonly links: Set<number>[] = [];

  /** Cut a surface of revolution along its first column. */
  public band(start: number, columns: number, rows: number, island: number): void {
    this.ringBand(Array.from({length:rows},(_,r)=>Array.from({length:columns},(_,c)=>start+r*columns+c)),island);
  }

  public ringBand(rings: number[][], island: number): void {
    const rows = rings.length, columns = rings[0]!.length;
    let period = 0, depth = 0;
    const distances = [0];
    for (let r=0; r<rows; r++) {
      let loop = 0, step = 0;
      for (let c=0; c<columns; c++) {
        const i = rings[r]![c]!;
        loop += length(sub(this.points[i]!,this.points[rings[r]![(c+1)%columns]!]!));
        if (r) step += length(sub(this.points[i]!,this.points[rings[r-1]![c]!]!));
      }
      period = Math.max(period,loop);
      if (r) distances.push(depth += Math.max(1e-5,step/columns));
    }
    for (let r=0;r<rows;r++) for (let c=0;c<columns;c++) {
      this.layout[rings[r]![c]!] = { u:period*c/columns, v:distances[r]!, period, island };
    }
  }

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

  /** Reduce folds in the leading half of a mirrored surface without moving fixed rims, the centre line or the neck seam. */
  public unfold(slopes: readonly Vec3[], normal: (p: Vec3) => Vec3, settle: (p: Vec3) => Vec3): void {
    const candidates: [number, number, number][] = [];
    for (let t = 0; t < this.triangles.length; t += 3) {
      const i = this.triangles[t]!, j = this.triangles[t + 1]!, k = this.triangles[t + 2]!;
      const a = this.points[i]!, b = this.points[j]!, c = this.points[k]!;
      if (a[0] + b[0] + c[0] <= 0) continue;
      const slope = slopes[i] ?? slopes[j] ?? slopes[k];
      if (!slope) continue;
      const face = cross(sub(b, a), sub(c, a));
      if (dot(face, slope) < 0.82 * length(face)) candidates.push([i, j, k]);
    }
    for (let pass = 0; pass < 6; pass++) {
      let moved = false;
      for (const ids of candidates) {
        const [i, j, k] = ids;
        const [a, b, c] = [this.points[i]!, this.points[j]!, this.points[k]!];
        const n = normal(scale(add(add(a, b), c), 1 / 3));
        const area = dot(n, cross(sub(b, a), sub(c, a)));
        if (area > 0) continue;
        const gradients = [sub(c, b), sub(a, c), sub(b, a)].map((edge, k) => {
          const i = ids[k]!;
          return this.held[i] || this.twins[i] !== undefined ? [0, 0, 0] as Vec3 : cross(n, edge);
        });
        const sum = gradients.reduce((s, g) => s + dot(g, g), 0);
        if (sum < 1e-10) continue;
        const correction = Math.min(0.4, (-area + sum * 0.03) / sum);
        gradients.forEach((g, k) => {
          if (!length(g)) return;
          const i = ids[k]!;
          this.points[i] = settle(add(this.points[i]!, scale(g, correction)));
          moved = true;
        });
      }
      if (!moved) break;
    }
    this.twins.forEach((a, b) => { if (a !== undefined) this.points[b] = this.reflected(a, a === b); });
  }

  /** Every point somewhere else. */
  public move(to: (p: Vec3, id: number) => Vec3): void {
    this.points.forEach((p, i) => { this.points[i] = to(p, i); });
  }

  /** The same points with some of the triangles. */
  public slice(from: number, to?: number): Net {
    const part = new Net();
    part.layout = this.layout;
    part.collar = this.collar;
    part.reverse = this.reverse;
    part.points.push(...this.points);
    part.triangles.push(...this.triangles.slice(from, to));
    return part;
  }

  public close(checkFolds = false): void {
    const at = (i: number): Vec3 => this.points[i]!;
    for (const [a, b, c, d] of this.quads) {
      let across = length(sub(at(a), at(c))) <= length(sub(at(b), at(d)));
      if (checkFolds) {
        // A short diagonal can pass outside a concave cell at a nostril or lip corner.
        const ab = sub(at(b), at(a)), bc = sub(at(c), at(b)), cd = sub(at(d), at(c)), da = sub(at(a), at(d));
        const first = dot(cross(ab, bc), cross(cd, da));
        const second = dot(cross(bc, cd), cross(da, ab));
        if ((across ? first : second) <= 0) across = first >= second;
      }
      if (across) {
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
