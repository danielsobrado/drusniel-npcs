import { eyes } from '../../config/face-motion.generated.json';
import { lerp, type Vec3 } from '../vec';
import type { Anatomy } from './Anatomy';
import { buildEar } from './ear';
import { FaceForm } from './FaceForm';
import { eyePose } from './eyes';
import { buildHeadNet, type LidRings } from './faceNet';
import { Net } from './Net';
import { mover, type FaceMoves } from './moves';
import { sweep } from './sweep';
import { buildTeeth } from './teeth';
import { unevenness } from './uneven';
import { yieldTo } from './yield';

export type BustPart = 'skin' | 'ear' | 'eye' | 'iris' | 'pupil' | 'tusk' | 'lining' | 'tooth' | 'gum' | 'tongue';

export interface Bust {
  readonly lids: readonly LidRings[];
  readonly form: FaceForm;
  readonly parts: readonly Piece[];
}

export interface Piece {
  readonly part: BustPart;
  readonly net: Net;
  /** How much of each point goes with the jaw, or of all of them. */
  readonly jaw: readonly number[] | number;
}

/** A band of the eyeball between two angles from where it looks. */
function ball({ anatomy: { eye: { radius: r } }, globe }: FaceForm, sign: number, from: number, to: number, rows: number): Net {
  return sweep(28, Array.from({ length: rows + 1 }, (_, i) => (turn: number): Vec3 => {
    const a = lerp(from, to, i / rows);
    // The clear front stands out a little.
    const reach = r * (1 + eyes.cornea * Math.max(0, 1 - (a / eyes.corneaArc) ** 2));
    return [globe[0] * sign + Math.sin(a) * Math.cos(turn) * reach, globe[1] + Math.sin(a) * Math.sin(turn) * reach, globe[2] + Math.cos(a) * reach];
  }), true);
}

/** What the soft parts move, and what is only carried. */
const SOFT: ReadonlySet<BustPart> = new Set(['skin', 'lining']);

export interface BustOptions {
  /** Without what gives a race away at once: ears and tusks. */
  readonly plain?: boolean;
  /** Without teeth, gums and tongue: whoever is a few steps away shows none of them, only the dark of the mouth. */
  readonly far?: boolean;
}

/** A bald head on its neck, as `poseBust` wants it: its lips do not yet know of its tusks. */
export function buildBust(anatomy: Anatomy, { plain = false, far = false }: BustOptions = {}): Bust {
  const form = new FaceForm(anatomy);
  const { net, skin, jaw, lids } = buildHeadNet(form);
  const parts: Piece[] = [{ part: 'skin', net: net.slice(0, skin), jaw }, { part: 'lining', net: net.slice(skin), jaw }];
  if (!far || (!plain && anatomy.tusk[0] > 0)) {
    const { upper, lower, tusks } = buildTeeth(form);
    if (!far) parts.push(
      { part: 'tooth', net: upper.teeth, jaw: 0 }, { part: 'gum', net: upper.gum, jaw: 0 },
      { part: 'tooth', net: lower.teeth, jaw: 1 }, { part: 'gum', net: lower.gum, jaw: 1 }, { part: 'tongue', net: lower.tongue, jaw: 1 }
    );
    if (!plain && tusks.triangles.length > 0) parts.push({ part: 'tusk', net: tusks, jaw: 1 });
  }
  for (const sign of [1, -1] as const) {
    parts.push(...([['pupil', 0, 0.2, 1], ['iris', 0.2, 0.5, 3], ['eye', 0.5, 1.7, 8]] as const).map(([part, from, to, rows]) => ({ part, net: ball(form, sign, from, to, rows), jaw: 0 })));
    if (!plain) parts.push({ part: 'ear', net: buildEar(form, sign), jaw: 0 });
  }
  const uneven = unevenness(anatomy);
  if (uneven) for (const { part, net: moved } of parts) if (SOFT.has(part) || part === 'tusk') moved.move(uneven);
  return { form, parts, lids };
}

/** The same head with its jaw and lips in a pose. The head it was made from stays as it is. */
export function poseBust({ form, parts, lids }: Bust, moves: FaceMoves = {}): Bust {
  const move = mover(form.anatomy, moves);
  const look = eyePose(form, lids, moves);
  const posed = parts.map(({ part, net, jaw }): Piece => {
    const copy = net.slice(0);
    copy.move((p, i) => move(p, typeof jaw === 'number' ? jaw : jaw[i]!, SOFT.has(part)));
    if (SOFT.has(part)) look.skin(copy);
    if (part === 'eye' || part === 'pupil' || part === 'iris') look.globe(copy);
    return { part, net: copy, jaw };
  });
  const tusks = posed.find(({ part }) => part === 'tusk');
  if (tusks) {
    const aside = yieldTo(tusks.net);
    for (const { part, net } of posed) if (part === 'skin') net.move(aside);
  }
  return { form, lids, parts: posed };
}
