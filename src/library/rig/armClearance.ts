import type { NpcMesh } from '../NpcMesh';
import { HUMANOID, boneIndex } from './bones';
import { SIDES, signOf, type Frame } from './Frame';

const MIN_DEG = 3;
const MAX_DEG = 26;
const CELL = 0.02;
const Z_COLS = 40;
const SAMPLES = 10;

const TRUNK_BONES = new Set(['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck'].map(boneIndex));

/**
 * Measures the minimum arm-hang clearance (berth, in normalized arm-reach units) so a character's
 * hanging forearms and hands clear their skinned trunk silhouette (belly, robes, plate armour).
 *
 * Adapted from Ara 3D Gen's body-clearance arm hang (`src/core/rig/arm-hang.ts`, MIT).
 */
export function armClearance(mesh: NpcMesh, frame: Frame): number {
  const { position, skinIndex, skinWeight, level } = mesh;
  const levelBones = HUMANOID.levels[level];
  const count = position.length / 3;
  if (!count) return 0;

  // Strongest canonical bone per vertex.
  const owner = new Int16Array(count).fill(-1);
  for (let v = 0; v < count; v++) {
    let best = 0;
    let bone = -1;
    const base = v * 4;
    for (let k = 0; k < 4; k++) {
      const w = skinWeight[base + k]!;
      if (w > best) {
        best = w;
        bone = levelBones[skinIndex[base + k]!] ?? -1;
      }
    }
    owner[v] = bone;
  }

  let requiredDeg = MIN_DEG;

  for (const side of SIDES) {
    const sign = signOf(side);
    const armIdx = boneIndex(`${side}Arm`);
    const foreIdx = boneIndex(`${side}ForeArm`);
    const twistIdx = boneIndex(`${side}ForeArmTwist`);
    const handIdx = boneIndex(`${side}Hand`);
    const S = frame.joints[armIdx];
    const E = frame.joints[foreIdx];
    const W = frame.joints[handIdx];
    if (!S || !E || !W) continue;

    const ex = E[0] - S[0], ey = E[1] - S[1], ez = E[2] - S[2];
    const wx = W[0] - E[0], wy = W[1] - E[1], wz = W[2] - E[2];
    const upper = Math.hypot(ex, ey, ez);
    const fore = Math.hypot(wx, wy, wz);
    if (upper <= 1e-5 || fore <= 1e-5) continue;

    const reach = upper + fore * 1.35;
    const foreSq = fore * fore;

    // Median forearm radius from vertices skinned to the forearm or twist bone.
    const radii: number[] = [];
    for (let v = 0; v < count; v++) {
      const b = owner[v]!;
      if (b !== foreIdx && b !== twistIdx) continue;
      const px = position[v * 3]! - E[0];
      const py = position[v * 3 + 1]! - E[1];
      const pz = position[v * 3 + 2]! - E[2];
      const t = Math.max(0, Math.min(1, (px * wx + py * wy + pz * wz) / foreSq));
      radii.push(Math.hypot(px - t * wx, py - t * wy, pz - t * wz));
    }
    radii.sort((a, b) => a - b);
    const radius = radii.length ? radii[radii.length >> 1]! : fore * 0.15;

    // Trunk outer silhouette on this side in a 2 cm (y, z) grid.
    const lo = S[1] - reach - CELL;
    const rows = Math.ceil((reach + 2 * CELL) / CELL);
    const z0 = S[2] - (Z_COLS * CELL) / 2;
    const outline = new Float32Array(rows * Z_COLS).fill(-Infinity);
    for (let v = 0; v < count; v++) {
      if (!TRUNK_BONES.has(owner[v]!)) continue;
      const row = Math.floor((position[v * 3 + 1]! - lo) / CELL);
      const col = Math.floor((position[v * 3 + 2]! - z0) / CELL);
      if (row < 0 || row >= rows || col < 0 || col >= Z_COLS) continue;
      const outX = position[v * 3]! * sign;
      const idx = row * Z_COLS + col;
      if (outX > outline[idx]!) outline[idx] = outX;
    }

    const span = Math.ceil(radius / CELL);
    const isClear = (deg: number): boolean => {
      const rad = (deg * Math.PI) / 180;
      const dx = sign * Math.sin(rad);
      const dy = -Math.cos(rad);
      const dz = 0.04;
      const invLen = 1 / Math.hypot(dx, dy, dz);
      for (let i = 0; i <= SAMPLES; i++) {
        const t = upper + ((reach - upper) * i) / SAMPLES;
        const x = (S[0] + dx * invLen * t) * sign;
        const y = S[1] + dy * invLen * t;
        const z = S[2] + dz * invLen * t;
        const row = Math.floor((y - lo) / CELL);
        if (row < 0 || row >= rows) continue;
        const c0 = Math.floor((z - z0) / CELL);
        for (let c = c0 - span; c <= c0 + span; c++) {
          if (c < 0 || c >= Z_COLS) continue;
          if (outline[row * Z_COLS + c]! > x - radius * 0.5) return false;
        }
      }
      return true;
    };

    let deg = MIN_DEG;
    while (deg < MAX_DEG && !isClear(deg)) deg++;
    if (deg > requiredDeg) requiredDeg = deg;
  }

  return Math.min(0.42, Math.sin((requiredDeg * Math.PI) / 180));
}
