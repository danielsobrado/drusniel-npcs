import { smooth, type Vec3 } from '../vec';

export interface DrapeGrid {
  readonly cols: number;
  readonly rows: number;
  /** Pin mask per row [0 = free, 1 = fully pinned]. Length `rows + 1`. */
  readonly pin: Float32Array;
  /** Minimum radial clearance from body axis per vertex (in XZ around `axisZ`). */
  readonly minRadius: Float32Array;
  /** Body axis Z per row. */
  readonly axisZ: Float32Array;
  /** Flat XYZ vertex positions: `(rows + 1) * (cols + 1) * 3`. Mutated in place. */
  readonly pos: Float32Array;
}

/**
 * Deterministic build-time quasi-static XPBD cloth relaxation on a closed cylindrical garment grid.
 * Relaxes hem folds under gravity, structural warp/weft constraints, and radial body clearance
 * at zero runtime cost.
 */
export function settleSkirtGrid(grid: DrapeGrid, gravity = 0.00055, iterations = 10): void {
  const { cols, rows, pin, minRadius, axisZ, pos } = grid;
  const stride = cols + 1;
  const count = (rows + 1) * stride;

  // Record rest warp (vertical) and weft (horizontal) edge lengths before gravity.
  const warpRest = new Float32Array(count);
  const weftRest = new Float32Array(count);
  const dist = (a: number, b: number): number => {
    const dx = pos[b * 3]! - pos[a * 3]!;
    const dy = pos[b * 3 + 1]! - pos[a * 3 + 1]!;
    const dz = pos[b * 3 + 2]! - pos[a * 3 + 2]!;
    return Math.hypot(dx, dy, dz);
  };
  for (let r = 0; r <= rows; r += 1) {
    for (let c = 0; c < cols; c += 1) {
      const idx = r * stride + c;
      const right = r * stride + ((c + 1) % cols);
      weftRest[idx] = dist(idx, right);
      if (r < rows) warpRest[idx] = dist(idx, (r + 1) * stride + c);
    }
  }

  const solveEdge = (a: number, b: number, rest: number, wA: number, wB: number, stiffness: number): void => {
    const wSum = wA + wB;
    if (wSum <= 0 || rest <= 1e-6) return;
    const ax = pos[a * 3]!, ay = pos[a * 3 + 1]!, az = pos[a * 3 + 2]!;
    const bx = pos[b * 3]!, by = pos[b * 3 + 1]!, bz = pos[b * 3 + 2]!;
    const dx = bx - ax, dy = by - ay, dz = bz - az;
    const len = Math.hypot(dx, dy, dz);
    if (len <= 1e-6) return;
    const corr = ((len - rest) / len) * stiffness / wSum;
    if (wA > 0) {
      pos[a * 3] = ax + dx * corr * wA;
      pos[a * 3 + 1] = ay + dy * corr * wA;
      pos[a * 3 + 2] = az + dz * corr * wA;
    }
    if (wB > 0) {
      pos[b * 3] = bx - dx * corr * wB;
      pos[b * 3 + 1] = by - dy * corr * wB;
      pos[b * 3 + 2] = bz - dz * corr * wB;
    }
  };

  for (let iter = 0; iter < iterations; iter += 1) {
    // 1. Gentle gravity pull on free lower rows (stronger near hem).
    for (let r = 0; r <= rows; r += 1) {
      const w = 1 - pin[r]!;
      if (w <= 0) continue;
      const g = gravity * w;
      for (let c = 0; c < cols; c += 1) {
        pos[(r * stride + c) * 3 + 1]! -= g;
      }
    }

    // 2. Structural XPBD distance constraints (warp vertical + weft circumferential).
    for (let r = 0; r <= rows; r += 1) {
      const wR = 1 - pin[r]!;
      const wNext = r < rows ? 1 - pin[r + 1]! : 0;
      for (let c = 0; c < cols; c += 1) {
        const idx = r * stride + c;
        const right = r * stride + ((c + 1) % cols);
        solveEdge(idx, right, weftRest[idx]!, wR, wR, 0.42);
        if (r < rows) solveEdge(idx, (r + 1) * stride + c, warpRest[idx]!, wR, wNext, 0.72);
      }
    }

    // 3. Mild circumferential bending relaxation + radial body clearance clamp.
    for (let r = 0; r <= rows; r += 1) {
      const w = 1 - pin[r]!;
      if (w <= 0) continue;
      const cz = axisZ[r]!;
      const blend = 0.08 * w;
      for (let c = 0; c < cols; c += 1) {
        const idx = r * stride + c;
        const prev = r * stride + ((c + cols - 1) % cols);
        const next = r * stride + ((c + 1) % cols);
        const mx = 0.5 * (pos[prev * 3]! + pos[next * 3]!);
        const my = 0.5 * (pos[prev * 3 + 1]! + pos[next * 3 + 1]!);
        const mz = 0.5 * (pos[prev * 3 + 2]! + pos[next * 3 + 2]!);
        let x = pos[idx * 3]! + (mx - pos[idx * 3]!) * blend;
        const y = pos[idx * 3 + 1]! + (my - pos[idx * 3 + 1]!) * blend * 0.35;
        let z = pos[idx * 3 + 2]! + (mz - pos[idx * 3 + 2]!) * blend;
        const dz = z - cz;
        const rad = Math.hypot(x, dz);
        const minR = minRadius[idx]!;
        if (rad < minR && rad > 1e-6) {
          const k = minR / rad;
          x *= k;
          z = cz + dz * k;
        }
        pos[idx * 3] = x;
        pos[idx * 3 + 1] = y;
        pos[idx * 3 + 2] = z;
      }
    }
  }

  // Sync seam column `cols` with column `0` so the closed cylinder stays seamless.
  for (let r = 0; r <= rows; r += 1) {
    const src = r * stride * 3;
    const dst = (r * stride + cols) * 3;
    pos[dst] = pos[src]!;
    pos[dst + 1] = pos[src + 1]!;
    pos[dst + 2] = pos[src + 2]!;
  }
}

/** Row pin factor: waist and above are fully pinned; lower skirt relaxes smoothly toward the hem. */
export const skirtPin = (share: number): number => smooth(-0.04, 0.22, share);

export function readGridPoint(pos: Float32Array, stride: number, row: number, col: number): Vec3 {
  const i = (row * stride + col) * 3;
  return [pos[i]!, pos[i + 1]!, pos[i + 2]!];
}
