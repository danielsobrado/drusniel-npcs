import { near } from '../../config/portrait.generated.json';
import { add, lerp, mix3, normalize, scale, smooth, type Vec3 } from '../vec';
import type { Anatomy } from './Anatomy';
import { Arch } from './Arch';
import type { FaceForm } from './FaceForm';
import { slitAt } from './features';
import { Net } from './Net';
import { sweep } from './sweep';

/** From the middle to the back: how wide, how high, and how far from a blade (0) to a block (1). In thousandths of a head. */
const UPPER = [[37, 42, 0], [29, 36, 0], [33, 43, 0.3], [30, 34, 0.7], [30, 32, 0.8], [43, 28, 1], [40, 26, 1]] as const;
const LOWER = [[23, 36, 0], [26, 36, 0], [29, 42, 0.3], [30, 34, 0.7], [31, 33, 0.8], [47, 28, 1], [44, 26, 1]] as const;
const CANINE = 2;

interface Tooth { readonly along: number; readonly wide: number; readonly high: number; readonly block: number; readonly index: number }

/** Teeth in a row, fitted to the arch they stand on. */
function row(arch: Arch, { teeth: { size } }: Anatomy): Tooth[] {
  const kinds = arch.lower ? LOWER : UPPER;
  // Where there is room to spare, none stand behind the last.
  const fit = Math.min(0.00108, (arch.long * 0.96) / kinds.reduce((sum, [wide]) => sum + wide, 0));
  let along = 0;
  return kinds.map(([wide, high, block], index) => {
    const here = { along: along + (wide * fit) / 2, wide: wide * fit, high: high * 0.001 * size, block, index };
    along += wide * fit;
    return here;
  });
}

/** Neighbours are never quite alike; the same in every mouth of a race, but for how crooked it is. */
const odd = (index: number, sign: number, salt: number): number => Math.sin(index * 12.9 + sign * 4.1 + salt * 7.7);

function tooth(net: Net, arch: Arch, { along, wide, high, block, index }: Tooth, sign: number, { teeth: { sharp, crooked }, soft: { sag } }: Anatomy, compact: boolean): void {
  const { x, z, out } = arch.at(along * sign);
  const down = arch.lower ? 1 : -1;
  const salt = arch.lower ? 1 : 0;
  const lean = odd(index, sign, salt) * crooked * 0.25;
  const height = high * (1 + odd(index, sign, salt + 2) * crooked * 0.13) * (1 - sag * 0.12);
  // Front teeth close past one another, back teeth on one another.
  const edge = arch.bite + down * lerp(0.005, -0.002, block) + down * (height - high);
  const point = Math.min(1, sharp + (index === CANINE ? 0.45 : 0)) * (1 - block * 0.6);
  const thick = lerp(0.02, 0.034, block);
  const ring = (v: number, across: number, deep: number) => (turn: number): Vec3 => {
    // Rather a box than an egg.
    const [c, s] = [Math.cos(turn), Math.sin(turn)];
    const square = (Math.abs(c) ** 3.4 + Math.abs(s) ** 3.4) ** (-1 / 3.4);
    const u = c * square * wide * 0.5 * across + lean * height * (v - 0.3);
    const w = s * square * thick * 0.5 * deep - thick * 0.12 * v * (1 - block);
    return [x + u * out[1] + w * out[0], edge - down * (1 - v) * (height + 0.02), z - u * out[0] + w * out[1]];
  };
  const blade = lerp(0.34, 0.86, block);
  sweep(compact ? near.dental : 10, [
    ring(0, 0, 0), ring(0, 0.7, 0.8), ring(0.3, 0.84, 1), ring(0.62, 0.97 - point * 0.2, lerp(0.78, 1, block)),
    ring(0.9, 0.95 - point * 0.6, blade), ring(1, 0.84 - point * 0.74, blade * 0.7), ring(1 - block * 0.04, 0, 0)
  ], down > 0, net);
}

/** A ridge along the arch that covers the roots, up between the teeth and down over them. */
function gum(arch: Arch, teeth: readonly Tooth[], { soft: { sag } }: Anatomy, compact: boolean): Net {
  const down = arch.lower ? 1 : -1;
  const steps = compact ? near.gumSteps : 72;
  return sweep(compact ? near.dental : 10, Array.from({ length: steps + 1 }, (_, i) => {
    const along = lerp(-1, 1, i / steps) * arch.long;
    const { x, z, out } = arch.at(along);
    const near = teeth.reduce((best, one) => (Math.abs(one.along - Math.abs(along)) < Math.abs(best.along - Math.abs(along)) ? one : best));
    const arc = Math.min(1, Math.abs(Math.abs(along) - near.along) / (near.wide / 2));
    // Gums draw back with the years.
    const rim = near.high * (1 - 0.2 * arc ** 2.2) + sag * 0.006;
    const end = i === 0 || i === steps ? 0.02 : 1;
    const [tall, deep] = [0.027 * end, (0.017 + (1 - arc) * 0.002) * end];
    return (turn: number): Vec3 => {
      const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
      // Full right up to its edge, or a dark slot would show above the teeth.
      const square = (Math.abs(cos) ** 3 + Math.abs(sin) ** 3) ** (-1 / 3);
      const [c, s] = [cos * square, sin * square];
      return [x + out[0] * deep * c, arch.bite - down * (rim + tall - s * down * tall), z + out[1] * deep * c];
    };
  }), true);
}

/** From the floor of the throat to behind the lower teeth. */
function tongue(arch: Arch, { mouth: { at: [y] } }: Anatomy): Net {
  const tip = arch.at(0).z - 0.03;
  const wide = arch.at(arch.long * 0.7).x - 0.03;
  return sweep(14, Array.from({ length: 13 }, (_, i) => {
    const v = i / 12;
    const across = wide * Math.sqrt(Math.max(0, 1 - smooth(0.45, 1, v) ** 2)) * lerp(0.75, 1, v);
    const tall = 0.03 * Math.sqrt(Math.max(0, 1 - v ** 6));
    const [cy, cz] = [y - 0.046 + 0.016 * Math.sin(v * Math.PI) - 0.004 * v, lerp(0.05, tip, v)];
    return (turn: number): Vec3 => {
      const [c, s] = [Math.cos(turn), Math.sin(turn)];
      // A furrow down the middle.
      return [across * c, cy + tall * s - (s > 0 ? 0.007 * Math.exp(-((c / 0.22) ** 2)) * (1 - v ** 4) : 0), cz];
    };
  }), false);
}

/** Points to a ring of a tusk. */
export const TUSK_POINTS = 12;

/** Out of its socket in the lower jaw, forward between the lips, then up. */
function tusk(net: Net, arch: Arch, teeth: readonly Tooth[], sign: number, anatomy: Anatomy): void {
  const [long, thick] = anatomy.tusk;
  const { bite } = anatomy.mouth;
  const lip = slitAt(anatomy, 0.64);
  const socket = arch.at(teeth[CANINE]!.along);
  const root: Vec3 = [socket.x, arch.bite - teeth[CANINE]!.high - 0.016, socket.z];
  const out = (v: number): Vec3 => add([lip[0], lip[1], lip[2] + bite * 0.12], [0.2 * long * v, long * 0.88 * v, long * 0.34 * Math.sin(v * 2.2)]);
  const path = (v: number): Vec3 => (v < 0 ? mix3(out(0), root, (-v / 0.5) ** 1.3) : out(v));
  sweep(TUSK_POINTS, [-0.5, -0.3, -0.12, 0, 0.15, 0.3, 0.45, 0.6, 0.75, 0.88, 0.96, 1].map((v) => {
    const c = path(v);
    const axis = normalize(add(path(Math.min(1, v + 0.02)), scale(path(v - 0.02), -1)));
    const side = normalize([axis[1] + axis[2], -axis[0], -axis[0]]);
    const ahead: Vec3 = [side[1] * axis[2] - side[2] * axis[1], side[2] * axis[0] - side[0] * axis[2], side[0] * axis[1] - side[1] * axis[0]];
    const up = Math.max(0, v);
    const r = thick * Math.sqrt(1 - up * 0.999) * (1 - 0.3 * up) * (v < 0 ? 1 + v * 0.3 : 1);
    return (turn: number): Vec3 => {
      const p = add(c, add(scale(side, Math.cos(turn) * r), scale(ahead, Math.sin(turn) * r)));
      return [p[0] * sign, p[1], p[2]];
    };
  }), sign > 0, net);
}

export function buildTusks(form: FaceForm): Net {
  const net = new Net();
  const arch = new Arch(form, true);
  const teeth = row(arch, form.anatomy);
  for (const sign of [1, -1]) tusk(net, arch, teeth, sign, form.anatomy);
  return net;
}

export interface Dentures { readonly upper: { readonly teeth: Net; readonly gum: Net }; readonly lower: { readonly teeth: Net; readonly gum: Net; readonly tongue: Net }; readonly tusks: Net }

/** All that is hard or wet behind the lips. What is `lower` goes with the jaw. */
export function buildTeeth(form: FaceForm, compact = false): Dentures {
  const { anatomy } = form;
  const tusked = anatomy.tusk[0] > 0;
  const jaw = (lower: boolean) => {
    const arch = new Arch(form, lower);
    const list = row(arch, anatomy);
    const teeth = new Net();
    for (const one of list) for (const sign of [1, -1]) if (!(lower && tusked && one.index === CANINE)) tooth(teeth, arch, one, sign, anatomy, compact);
    return { arch, list, teeth, gum: gum(arch, list, anatomy, compact) };
  };
  const [upper, lower] = [jaw(false), jaw(true)];
  const tusks = new Net();
  if (tusked) for (const sign of [1, -1]) tusk(tusks, lower.arch, lower.list, sign, anatomy);
  return {
    upper: { teeth: upper.teeth, gum: upper.gum },
    lower: { teeth: lower.teeth, gum: lower.gum, tongue: tongue(lower.arch, anatomy) },
    tusks
  };
}
