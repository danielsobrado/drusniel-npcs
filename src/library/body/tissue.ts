import type { NpcMesh } from '../NpcMesh';
import { clamp, smooth } from '../vec';
import type { Figure } from './Figure';
import { ZONE } from './MeshDraft';

const falloff = (d: number, r: number) => Math.exp(-((d / r) ** 2));

export function tissueOf({ head, frame, dna }: Figure, mesh: NpcMesh): Uint8Array {
  const data = new Uint8Array(mesh.traits.length);
  const { eye, nose, mouth, cheek, skull } = head.form!.anatomy;
  const h = frame.headHeight;
  for (const chart of mesh.charts)
    for (let i = chart.start; i < chart.start + chart.count; i++) {
      const j = 3 * i,
        k = 4 * i;
      if (mesh.traits[k] !== ZONE.skin) continue;
      const p = [mesh.position[j]!, mesh.position[j + 1]!, mesh.position[j + 2]!] as const;
      let thin = 0.08,
        blood = 0,
        wet = 0;
      const [px, y, z] = head.local(p),
        x = Math.abs(px);
      if (chart.role === 'face') {
        const front = smooth(0.07, 0.25, z);
        const ear = smooth(skull.size[0] * 0.78, skull.size[0] * 1.1, x);
        const lip = falloff(Math.hypot(Math.max(0, x - mouth.half), y - mouth.at[0]) * h, 0.006) * front;
        const wing = falloff(Math.hypot(x - nose.wing[0], y - nose.tip[0]) * h, 0.005) * front;
        const flush = falloff(Math.hypot(x - cheek.at[0], y - cheek.at[1]) * h, 0.024) * front;
        const tip = falloff(Math.hypot(x, y - nose.tip[0]) * h, 0.01) * front;
        thin = Math.max(thin, ear * (0.5 + 0.45 * Math.abs(mesh.normal[j + 2]!)), 0.66 * wing, 0.48 * lip);
        blood = Math.max(0.65 * flush, 0.75 * tip, 0.5 * ear, 0.9 * lip);
        const u = (x - eye.at[0]) / eye.long;
        if (Math.abs(u) < 1) wet = front * falloff((y - eye.at[1] + eye.open * 0.5 * Math.sqrt(1 - u * u)) * h, 0.00055);
      }
      const covered = dna.wear.head !== 'none' && y > 0.18;
      const exposure =
        (0.25 + 0.55 * Math.max(0, mesh.normal[j + 1]!) + 0.2 * Math.max(0, mesh.normal[j + 2]!)) * (covered ? 0.2 : 1);
      data.set(
        [thin, blood, exposure, wet].map((v) => Math.round(clamp(v) * 255)),
        k
      );
    }
  return data;
}
