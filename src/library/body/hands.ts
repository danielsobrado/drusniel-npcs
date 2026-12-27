import { ARM_AXIS, PALM_AXIS, SIDES, jointOf } from '../rig/Frame';
import { add, along, lerp, mix3, profile, scale, smooth, type Vec3 } from '../vec';
import type { Figure } from './Figure';
import { tube, type Weights, type Zone } from './MeshDraft';

const FINGERS = [['Index', 1], ['Middle', 1.05], ['Ring', 1], ['Pinky', 0.86]] as const;

/** Hands with fingers from near by, mittens farther off. `zone` is skin, or leather for gloves. */
export function buildHands(figure: Figure, zone: Zone, thick = 1): void {
  const { draft, frame } = figure;
  const h = frame.handLength;
  const lean = 1 - figure.dna.body.feminine * 0.12;
  for (const side of SIDES) {
    const axis = ARM_AXIS[side];
    const palm = PALM_AXIS[side];
    const wrist = jointOf(frame, `${side}Hand`);
    const at = (down: number, front: number, inward = 0): Vec3 => add(wrist, add(add(scale(axis, down * h), [0, 0, front * h]), scale(palm, inward * h)));
    const hand: Weights = [[`${side}Hand`, 1]];
    const blade = profile([[0, 0.165, 0.13], [0.18, 0.2, 0.135], [0.45, 0.235, 0.12], [0.56, 0.21, 0.085]]);
    const mitten = !figure.near;
    tube(draft, { zone, cols: figure.count(16, 6), rows: figure.count(7, 2), facing: [0, 0, 1], caps: ['open', 'round'] }, (v) => {
      const down = lerp(-0.1, mitten ? 0.98 : 0.52, v);
      const [wide = 0, deep = 0] = blade(down);
      const close = mitten ? 1 - smooth(0.6, 1, down) * 0.55 : 1;
      const wristShare = smooth(0.02, -0.1, down);
      return { c: at(down, 0.005, mitten ? smooth(0.5, 1, down) * 0.12 : 0), front: wide * h * thick * close, side: (deep + (figure.dna.appearance ? 0.024*Math.exp(-(((v-0.37)/0.21)**2)) : 0)) * h * 0.62 * thick * lean * close, square: 2.6, w: [[`${side}Hand`, 1 - wristShare * 0.6], [`${side}ForeArmTwist`, wristShare * 0.6]], shade: 0.95 };
    });
    if (figure.far) continue;
    const thumb1 = jointOf(frame, `${side}HandThumb1`);
    const thumb2 = jointOf(frame, `${side}HandThumb2`);
    const root = at(0.08, 0.06, 0.02);
    const tip = add(thumb2, scale(add(add(scale(axis, 0.2), [0, 0, 0.1]), scale(palm, 0.03)), h));
    tube(draft, { zone, cols: figure.count(10, 5), rows: figure.count(9, 3), facing: palm, caps: ['round', 'round'] }, (v) => {
      const c = v < 0.35 ? mix3(root, thumb1, v / 0.35) : v < 0.68 ? mix3(thumb1, thumb2, (v - 0.35) / 0.33) : mix3(thumb2, tip, (v - 0.68) / 0.32);
      const r = lerp(0.092, 0.056, v) * h * thick * lean;
      const [first, second] = [smooth(0.25, 0.45, v), smooth(0.6, 0.76, v)];
      return { c, front: r, side: r, w: [[`${side}Hand`, 1 - first], [`${side}HandThumb1`, first * (1 - second)], [`${side}HandThumb2`, second]] };
    });
    if (mitten) continue;
    for (const [name, long] of FINGERS) {
      const first = jointOf(frame, `${side}Hand${name}1`);
      const second = jointOf(frame, `${side}Hand${name}2`);
      const end = along(second, axis, 0.235 * long * h);
      tube(draft, { zone, cols: 9, rows: 10, facing: palm, caps: ['open', 'round'], swell: (_, v) => (figure.dna.appearance ? 0.011 : 0.006) * h * Math.exp(-(((v - 0.53) / 0.08) ** 2)) }, (v) => {
        const c = v < 0.5 ? mix3(along(first, axis, -0.1 * h), second, v / 0.5) : mix3(second, end, (v - 0.5) / 0.5);
        const r = lerp(0.056, 0.042, v) * (name === 'Pinky' ? 0.86 : 1) * h * thick * lean;
        const [a, b] = [smooth(0.06, 0.26, v), smooth(0.42, 0.6, v)];
        return { c: add(c, scale(palm, 0.02 * h * v * v)), front: r, side: r, w: [...hand.map(([bone]) => [bone, 1 - a] as const), [`${side}Hand${name}1`, a * (1 - b)], [`${side}Hand${name}2`, b]], shade: lerp(0.8, 1, smooth(0, 0.3, v)) };
      });
    }
  }
}
