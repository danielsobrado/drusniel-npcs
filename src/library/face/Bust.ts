import { add, lerp, normalize, scale, type Vec3 } from '../vec';
import type { Anatomy } from './Anatomy';
import { buildEar } from './ear';
import { FaceForm } from './FaceForm';
import { buildHeadNet } from './faceNet';
import { Net } from './Net';
import { unevenness } from './uneven';

export type BustPart = 'skin' | 'ear' | 'eye' | 'iris' | 'pupil' | 'tusk' | 'lining';

export interface Bust {
  readonly form: FaceForm;
  readonly parts: readonly { readonly part: BustPart; readonly net: Net }[];
}

/** Rings along an axis. */
function sweep(count: number, rings: readonly ((turn: number) => Vec3)[], turned: boolean): Net {
  const net = new Net();
  let last: number[] = [];
  for (const ring of rings) {
    const next = Array.from({ length: count }, (_, i) => net.point(ring((i / count) * Math.PI * 2)));
    if (last.length) next.forEach((a, i) => {
      const j = (i + 1) % count;
      if (turned) net.quad(last[j]!, last[i]!, a, next[j]!);
      else net.quad(last[i]!, last[j]!, next[j]!, a);
    });
    last = next;
  }
  net.close();
  return net;
}

/** A band of the eyeball between two angles from where it looks. */
function ball({ anatomy: { eye: { radius: r } }, globe }: FaceForm, sign: number, from: number, to: number, rows: number): Net {
  return sweep(28, Array.from({ length: rows + 1 }, (_, i) => (turn: number): Vec3 => {
    const a = lerp(from, to, i / rows);
    // The clear front stands out a little.
    const reach = r * (1 + 0.035 * Math.max(0, 1 - (a / 0.62) ** 2));
    return [globe[0] * sign + Math.sin(a) * Math.cos(turn) * reach, globe[1] + Math.sin(a) * Math.sin(turn) * reach, globe[2] + Math.cos(a) * reach];
  }), true);
}

function tusk(form: FaceForm, sign: number): Net {
  const [long, thick] = form.anatomy.tusk;
  const root = form.slit(0.64);
  const { bite } = form.anatomy.mouth;
  const path = (v: number): Vec3 => add([root[0], root[1] - 0.022, root[2] - 0.004 + bite * 0.55], [0.2 * long * v, long * v, long * (0.34 * Math.sin(v * 2.2))]);
  return sweep(12, [0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.88, 0.96, 1].map((v) => {
    const c = path(v);
    const axis = normalize([0.2, 1, 0.34 * 2.2 * Math.cos(v * 2.2)]);
    const side: Vec3 = [1, -axis[0], 0];
    const ahead: Vec3 = [0, -axis[2], axis[1]];
    const r = thick * Math.sqrt(1 - v * 0.999) * (1 - 0.3 * v);
    return (turn: number): Vec3 => {
      const p = add(c, add(scale(side, Math.cos(turn) * r), scale(ahead, -Math.sin(turn) * r)));
      return [p[0] * sign, p[1], p[2]];
    };
  }), sign > 0);
}

/** A bald head on its neck. `plain` leaves out what gives a race away at once: ears and tusks. */
export function buildBust(anatomy: Anatomy, plain = false): Bust {
  const form = new FaceForm(anatomy);
  const { net, skin } = buildHeadNet(form);
  const parts: { part: BustPart; net: Net }[] = [{ part: 'skin', net: net.slice(0, skin) }, { part: 'lining', net: net.slice(skin) }];
  for (const sign of [1, -1] as const) {
    parts.push({ part: 'pupil', net: ball(form, sign, 0, 0.2, 1) }, { part: 'iris', net: ball(form, sign, 0.2, 0.5, 3) }, { part: 'eye', net: ball(form, sign, 0.5, 1.7, 8) });
    if (plain) continue;
    parts.push({ part: 'ear', net: buildEar(form, sign) });
    if (anatomy.tusk[0] > 0) parts.push({ part: 'tusk', net: tusk(form, sign) });
  }
  const move = unevenness(anatomy);
  if (move) for (const { part, net: moved } of parts) if (part === 'skin' || part === 'lining' || part === 'tusk') moved.move(move);
  return { form, parts };
}
