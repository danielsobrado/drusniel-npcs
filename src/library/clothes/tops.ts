import art from '../../config/appearance.generated.json';
import type { NpcWear } from '../catalog';
import type { Figure } from '../body/Figure';
import { armTube } from '../body/limbs';
import type { Zone } from '../body/MeshDraft';
import { SIDES, jointOf, signOf, type Side } from '../rig/Frame';
import { lerp, smooth } from '../vec';
import { melt, shareBones } from './armhole';
import { tailored } from './tailoring';
import { Cover, drawCover, type Cut } from './Cover';

interface Sleeve {
  readonly zone: Zone;
  /** Share of the arm it covers. */
  readonly to: number;
  readonly ease: number;
  /** How much wider it is at the wrist. */
  readonly wide?: number;
  readonly mail?: number;
}

interface Top {
  readonly cut: Cut;
  readonly sleeve: Sleeve;
  /** What shows at the throat and the arms under it. */
  readonly under?: { readonly cut: Cut; readonly sleeve: Sleeve };
}

const SHIRT: Cut = { zone: 'linen', hem: 0.1, top: 0.965, drop: 0.07, ease: 0.008, flare: 0.05, folds: 0.004 };
const LINEN_SLEEVE: Sleeve = { zone: 'linen', to: 0.97, ease: 0.016, wide: 0.006 };
const PADDING: Cut = { zone: 'second', hem: 0.34, top: 0.985, drop: 0.02, ease: 0.014, flare: 0.16, folds: 0.004, ridges: 22 };

const TOPS: Readonly<Record<NpcWear['top'], Top>> = {
  tunic: { cut: { zone: 'main', hem: 0.36, top: 0.965, drop: 0.05, ease: 0.012, flare: 0.3, folds: 0.009 }, sleeve: { zone: 'main', to: 0.96, ease: 0.013 } },
  shirt: { cut: { ...SHIRT, hem: 0.16, flare: 0.2, folds: 0.006 }, sleeve: LINEN_SLEEVE },
  vest: { cut: { zone: 'main', hem: 0.1, top: 0.95, drop: 0.24, ease: 0.019, flare: 0.25, folds: 0.002, open: true }, sleeve: LINEN_SLEEVE, under: { cut: SHIRT, sleeve: LINEN_SLEEVE } },
  robe: { cut: { zone: 'main', hem: 0.94, top: 0.97, drop: 0.07, ease: 0.02, flare: 0.42, folds: 0.013, open: true }, sleeve: { zone: 'main', to: 0.98, ease: 0.018, wide: 0.05 } },
  dress: { cut: { zone: 'main', hem: 0.92, top: 0.945, drop: 0.12, ease: 0.008, flare: 0.72, folds: 0.016 }, sleeve: { zone: 'main', to: 0.94, ease: 0.01 } },
  padded: { cut: { ...PADDING, zone: 'main' }, sleeve: { zone: 'main', to: 0.96, ease: 0.016 } },
  mail: { cut: { zone: 'metal', hem: 0.3, top: 0.985, drop: 0.02, ease: 0.02, flare: 0.22, folds: 0.004, mail: 1 }, sleeve: { zone: 'metal', to: 0.42, ease: 0.02, mail: 1 }, under: { cut: PADDING, sleeve: { zone: 'main', to: 0.96, ease: 0.012 } } },
  plate: { cut: { zone: 'metal', hem: 0.3, top: 0.985, drop: 0.02, ease: 0.018, flare: 0.24, folds: 0.002, mail: 1 }, sleeve: { zone: 'metal', to: 0.6, ease: 0.016, mail: 1 }, under: { cut: PADDING, sleeve: { zone: 'main', to: 0.96, ease: 0.01 } } }
};

/** Who works with their hands rolls their sleeves up. */
const ROLLED = 0.45;
/** Share of a sleeve that can be near the trunk. */
const ROOT = 0.5;

function sleeves(figure: Figure, { zone, to, ease, wide = 0, mail = 0 }: Sleeve, from = 0.02, sewn?: Cover): void {
  const k = figure.frame.wide;
  const style = figure.dna.appearance;
  const cuff = style && !mail ? art.construction[style.culture][3]! : 0;
  for (const side of SIDES) {
    armTube(figure, side, {
      zone, from, to, creases: mail > 0 ? 0.0015 : 0.0042, caps: ['round', figure.far ? 'hem' : 'lined'], detail: mail,
      lift: (v) => k * (ease + cuff*smooth(to-0.085,to-0.018,v) + wide * smooth(0.5, 1, v) ** 1.6 + (to === ROLLED ? 0.008 * smooth(to - 0.09, to - 0.04, v) : 0)),
      edge: (v) => (v > to - 0.035 ? 1 : 0),
      ...(sewn && figure.dna.appearance && !figure.far ? { join: (p, out, w, v) => {
        if (v > ROOT) return { p, w };
        const trunk = sewn.near(p);
        return { p: melt(figure, p, out, trunk), w: shareBones(figure, w, trunk) };
      } } : {})
    });
  }
}

/** Three lames over one shoulder. */
function pauldron(figure: Figure, side: Side, zone: Zone, off = 0): void {
  const { frame, draft } = figure;
  const joint = jointOf(frame, `${side}Arm`);
  const sign = signOf(side);
  const overlap = figure.dna.appearance ? art.construction[figure.dna.appearance.culture][0]! : 0;
  for (const [index, drop] of (figure.far ? [0] : [0, 1, 2]).entries()) {
    const r = (0.086 + off - index * 0.005) * frame.wide;
    draft.grid({ zone, cols: figure.count(20, 6), rows: figure.count(7, 3), inside: joint }, (u, v) => {
      const turn = lerp(-1.75, 1.75, u);
      const rise = lerp(index === 0 ? 1.5 : 0.62, -0.12, v);
      const lip = v > 0.85 ? 0.004 + overlap*0.25 : 0;
      const out = Math.cos(rise) * (r + lip);
      return { p: [joint[0] + sign * (Math.cos(turn) * out - 0.012 + drop * 0.013), joint[1] + Math.sin(rise) * r * 0.8 + 0.012 - drop * (0.036-overlap) * frame.wide, joint[2] + Math.sin(turn) * out], w: [[`${side}Shoulder`, 0.45], [`${side}Arm`, 0.55]], shade: v > 0.85 ? 0.9 : 1, edge: v > 0.85 ? 1 : 0 };
    });
  }
}

/** Breastplate and shoulder pieces over the mail. */
function plates(figure: Figure, cover: Cover): Cover {
  const chest = new Cover(figure, { zone: 'metal', hem: -0.16, top: 0.95, drop: 0.05, ease: 0.034, flare: 0, folds: 0 }, false);
  drawCover(figure, chest, cover.y(0.26));
  for (const side of SIDES) pauldron(figure, side, 'metal');
  return chest;
}

/** The skin a neckline shows. */
function throat(figure: Figure): void {
  const { torso, draft } = figure;
  draft.grid({ zone: 'skin', cols: figure.count(48, 8), rows: figure.count(16, 3), closed: true }, (u, v) => {
    const [angle, share] = [u * Math.PI * 2, lerp(0.7, 1.04, v)];
    // Its top goes in under the neck, or it shows there as a patch.
    return { p: torso.at(share, angle, -0.004 - 0.05 * smooth(0.95, 1.01, share)), w: torso.yoke(share, angle), shade: 0.92 };
  });
}

/** Dresses trunk and arms. The arms' bare part starts at the share it returns. */
export function buildTop(figure: Figure): { cover: Cover; bareArm: number } {
  const { wear, manner } = figure.dna;
  const top = TOPS[wear.top];
  const belted = wear.waist !== 'none' && top.cut.zone !== 'metal';
  const rolls = (sleeve: Sleeve): Sleeve => (sleeve.zone === 'linen' && (manner.work === 'hammer' || manner.work === 'tend' || wear.over === 'apron') ? { ...sleeve, to: ROLLED } : sleeve);
  const sewnEase = ({ cut, sleeve }: Pick<Top, 'cut' | 'sleeve'>): number | undefined => (cut.zone === sleeve.zone ? sleeve.ease * figure.frame.wide : undefined);
  const cover = new Cover(figure, tailored(figure, top.cut), belted, sewnEase(top));
  drawCover(figure, cover);
  const reach = rolls(top.sleeve);
  let bareArm = reach.to;
  if (top.under) {
    const under = new Cover(figure, top.under.cut, belted, sewnEase(top.under));
    const longer = top.under.cut.hem > top.cut.hem && !figure.dna.body.form;
    const sleeve = rolls(top.under.sleeve);
    drawCover(figure, under, under.y(0.56));
    // The skirt of what is under shows only where it is the longer one.
    if (longer) drawCover(figure, new Cover(figure, { ...top.under.cut, top: -0.06, drop: 0 }, false));
    sleeves(figure, sleeve, top.sleeve.zone === sleeve.zone ? 0.02 : top.sleeve.to - 0.1, top.sleeve.zone === sleeve.zone ? under : undefined);
    bareArm = sleeve.to;
  }
  if (!top.under || top.sleeve.zone !== top.under.sleeve.zone) sleeves(figure, reach, 0.02, sewnEase(top) === undefined ? undefined : cover);
  const { shoulder } = figure.dna.marks;
  // It is buckled over a cape, a fur or the collar of a hood.
  const caped = wear.head === 'hood' || wear.back === 'cape' || wear.over === 'mantle' || wear.over === 'shawl';
  if (shoulder !== 'none' && wear.top !== 'plate') pauldron(figure, shoulder === 'left' ? 'Left' : 'Right', 'leather', caped ? 0.05 : 0.012);
  if (Math.max(top.cut.drop, top.under?.cut.drop ?? 0) > 0.03) throat(figure);
  return { cover: wear.top === 'plate' ? plates(figure, cover) : cover, bareArm };
}
