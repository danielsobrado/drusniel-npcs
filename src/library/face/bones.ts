import type { Field } from '../body/fields';
import { smooth, type Vec3 } from '../vec';
import type { Anatomy } from './Anatomy';
import { bone, egg, layered, off, on, type Layer } from './parts';

export function skull({ skull: { size, at: [y, z], flat } }: Anatomy): Field {
  const field = layered(() => 9, [on(egg([0, y, z], size), 0.01)]);
  return flat === 0 ? field : (p) => field([p[0], p[1], p[2] + flat * Math.max(0, (p[1] - 0.1) / 0.3) * smooth(-0.1, 0.3, p[2])]);
}

/** Jaw, cheeks and brow, and the flesh between them. */
export function masses({ skull: { size: [wide] }, cheek, brow, mouth, jaw, soft: { fat, sag } }: Anatomy): Layer[] {
  const [cx, cy, cz] = cheek.at;
  const [jx, jy, jz] = jaw.corner;
  const [chinX, chinY, chinZ] = jaw.chin;
  const lean = Math.max(0, Math.min(1, cheek.hollow - fat * 0.7 + sag * 0.25));
  const plump = Math.max(0, fat);
  // A lean face is lean over the jaw too, or its cheek would swell under the hollow.
  const thick = jaw.thick * (1 - lean * 0.16);
  const hinge: Vec3 = [wide * 0.76, -0.06, 0];
  const ridge = brow.z - brow.thick * 0.5;
  return [
    on(egg([0, -0.1, 0.11], [cx + 0.03, 0.32, 0.235]), 0.09),
    // The jaw: up to its hinge, and forward to the chin.
    on(bone([jx, jy, jz], hinge, thick, thick * 0.8), 0.11),
    // The chewing muscle and the cheek fill what lies between the bones.
    on(bone([wide * 0.75, -0.075, 0.09], [jx * (0.96 - lean * 0.1), jy + 0.03, jz + 0.06], thick * (1.27 - lean * 0.2), thick * 0.92), 0.13),
    on(egg([cx * (0.98 - lean * 0.22), (cy + jy) / 2 - plump * 0.02, cz - 0.07 + plump * 0.012], [0.084 + plump * 0.02, 0.13, 0.102 - lean * 0.036 + plump * 0.012]), 0.1),
    on(bone([jx, jy, jz], [chinX, chinY + 0.012, chinZ - jaw.big * 0.5], thick, jaw.big * 0.9), 0.08),
    on(egg([0, chinY, chinZ], [chinX + jaw.big * 0.5, jaw.big * 0.95, jaw.big]), 0.06),
    on(egg([0, mouth.at[0] + 0.01, mouth.at[1] - 0.155], [mouth.muzzle, 0.125, 0.14]), 0.085),
    on(egg([cx * 0.96, cy, cz - 0.004], [cheek.thick * 1.3, cheek.thick * 1.25, cheek.thick]), 0.11),
    on(bone([cx, cy + 0.01, cz - 0.035], [wide * 0.75, -0.05, 0.03], cheek.thick * 0.66, 0.024), 0.13),
    off(egg([(cx + jx) / 2 + 0.165 - lean * 0.1, (cy + jy) / 2, (cz + jz) / 2 + 0.07], [0.05, 0.09 + lean * 0.03, 0.11]), 0.14),
    off(egg([wide + 0.052 - sag * 0.012, 0.12, 0.19], [0.05, 0.12, 0.11]), 0.12),
    on(bone([0.045, brow.y - brow.drop, ridge], [0.15, brow.y + 0.012, ridge - 0.035], brow.thick, brow.thick * 0.92), 0.05),
    on(bone([0.15, brow.y + 0.012, ridge - 0.035], [0.232, brow.y - 0.032, brow.z - 0.145], brow.thick * 0.92, brow.thick * 0.6), 0.08),
    ...(plump + sag > 0.02 ? [on(egg([jx * 0.62 + chinX * 0.3, chinY + 0.055, (jz + chinZ) / 2], [0.05 + plump * 0.022, 0.05 + plump * 0.025 + sag * 0.012, 0.085]), 0.07)] : [])
  ];
}

/** The neck, its two cords, the voice box and what hangs under a chin. */
export function throat({ skull: { size: [wide] }, jaw: { chin: [chinX, chinY, chinZ] }, neck: [broad, deep, voice], soft: { fat, sag } }: Anatomy): Layer[] {
  const loose = Math.max(0, fat) + sag * 0.35;
  return [
    on(bone([0, -0.24, -0.075], [0, -1, -0.13], broad * 0.9, broad * 1.02), 0.12),
    // The muscle from the back of the head widens it toward the shoulders.
    on(bone([wide * 0.3, -0.34, -0.17], [broad * 1.12, -1.02, -0.13], 0.05, 0.075), 0.13),
    // The floor of the mouth slopes from the chin to the throat.
    on(egg([0, chinY - 0.012 - loose * 0.03, chinZ - 0.17], [chinX + 0.075, 0.052 + loose * 0.03, 0.14]), 0.09),
    on(bone([wide * 0.62, -0.1, -0.09], [0.05, -0.86, deep - 0.16], 0.036, 0.028), 0.075),
    ...(voice > 0 ? [on(egg([0, -0.665, deep - 0.15], [0.045, 0.075, 0.03 + voice]), 0.08)] : [])
  ];
}

export function sockets({ eye: { at: [x, y, z], radius: r }, soft: { sag, fat } }: Anatomy): Layer[] {
  const deep = sag * 0.12 - fat * 0.05;
  return [
    off(egg([x - 0.004, y + 0.008, z + 0.028], [r * 1.42, r * (0.94 + deep * 0.5), r * (1.05 + deep)]), 0.055),
    // Deepest beside the root of the nose.
    off(egg([x * 0.52, y + 0.004, z + 0.028], [r * 0.5, r * 0.75, r * (0.62 + deep)]), 0.035)
  ];
}
