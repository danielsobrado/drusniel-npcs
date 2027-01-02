import { ARM_AXIS, PALM_AXIS, SIDES, jointOf, type Side } from '../rig/Frame';
import { add, along, lerp, mix3, normalize, profile, rotate, scale, smooth, sub, type Vec3 } from '../vec';
import { FINGERS as LINKS, fingerTurns, fitGrip } from '../rig/grip';
import { boneIndex } from '../rig/bones';
import type { Figure } from './Figure';
import { tube, type Weights, type Zone } from './MeshDraft';

const FINGERS = [['Index', 1], ['Middle', 1.05], ['Ring', 1], ['Pinky', 0.86]] as const;

/** How far the fingers of an empty hand, and of one that holds what no grip is fitted to, are closed. */
const [LOOSE, CLOSED] = [0.3, 0.92];

/** Closes the fingers drafted from vertex `start` on, for a level whose skeleton has none: round what is held, or at ease. */
function closeFingers({ draft, frame, dna }: Figure, side: Side, start: number): void {
  const tool = side === 'Left' ? dna.wear.left : dna.wear.right;
  const turns = fingerTurns(side, tool === 'none' ? LOOSE : CLOSED, fitGrip(frame, dna, side));
  const links = new Map(LINKS.flatMap((name) => {
    const [first, second] = [jointOf(frame, `${side}Hand${name}1`), jointOf(frame, `${side}Hand${name}2`)];
    const [a, b] = turns[name];
    const knuckle = add(first, rotate(a, sub(second, first)));
    return [
      [boneIndex(`${side}Hand${name}1`), { turn: a, from: first, to: first }],
      [boneIndex(`${side}Hand${name}2`), { turn: b, from: second, to: knuckle }]
    ] as const;
  }));
  for (let i = start; i < draft.vertices; i += 1) {
    const [p, n] = [draft.position, draft.normal].map((list) => list.slice(i * 3, i * 3 + 3) as unknown as Vec3) as [Vec3, Vec3];
    let [place, normal]: [Vec3, Vec3] = [[0, 0, 0], [0, 0, 0]];
    for (let k = i * 4; k < i * 4 + 4; k += 1) {
      const share = draft.skinWeight[k]!;
      const link = links.get(draft.skinIndex[k]!);
      place = along(place, link ? add(link.to, rotate(link.turn, sub(p, link.from))) : p, share);
      normal = along(normal, link ? rotate(link.turn, n) : n, share);
    }
    for (let k = 0; k < 3; k += 1) [draft.position[i * 3 + k], draft.normal[i * 3 + k]] = [place[k]!, normalize(normal)[k]!];
  }
}

/** Hands with fingers, which move from near by and are closed for good at the middle level; mittens farther off. `zone` is skin, or leather for gloves. */
export function buildHands(figure: Figure, zone: Zone, thick = 1): void {
  const { draft, frame } = figure;
  const h = frame.handLength;
  const { feminine, heavy = 0 } = figure.dna.body;
  const lean = (1 - feminine * 0.12) * (1 + heavy * 0.24);
  for (const side of SIDES) {
    const axis = ARM_AXIS[side];
    const palm = PALM_AXIS[side];
    const wrist = jointOf(frame, `${side}Hand`);
    const at = (down: number, front: number, inward = 0): Vec3 => add(wrist, add(add(scale(axis, down * h), [0, 0, front * h]), scale(palm, inward * h)));
    const hand: Weights = [[`${side}Hand`, 1]];
    const blade = profile([[0, 0.165, 0.13], [0.18, 0.2, 0.135], [0.45, 0.235, 0.12], [0.56, 0.21, 0.085]]);
    const mitten = figure.far;
    tube(draft, { zone, cols: figure.count(16, 6), rows: figure.count(7, 2), facing: [0, 0, 1], caps: ['open', 'round'] }, (v) => {
      const down = lerp(-0.2, mitten ? 0.98 : 0.52, v);
      const [wide = 0, deep = 0] = blade(down);
      const close = mitten ? 1 - smooth(0.6, 1, down) * 0.55 : 1;
      const wristShare = smooth(0.06, -0.2, down);
      return { c: at(down, 0.005, mitten ? smooth(0.5, 1, down) * 0.12 : 0), front: wide * h * thick * close * (1 + heavy * 0.14), side: (deep + (figure.dna.appearance ? 0.024*Math.exp(-(((v-0.37)/0.21)**2)) : 0)) * h * 0.62 * thick * lean * close, square: 2.6, w: [[`${side}Hand`, 1 - wristShare * 0.6], [`${side}ForeArmTwist`, wristShare * 0.6]], shade: 0.95 };
    });
    if (mitten) continue;
    const start = draft.vertices;
    const thumb1 = jointOf(frame, `${side}HandThumb1`);
    const thumb2 = jointOf(frame, `${side}HandThumb2`);
    const root = at(0.08, 0.06, 0.02);
    const tip = add(thumb2, scale(add(add(scale(axis, 0.2), [0, 0, 0.1]), scale(palm, 0.03)), h));
    tube(draft, { zone, cols: figure.count(10, 5), rows: figure.count(9, 3), facing: palm, caps: figure.near ? ['round', 'round'] : ['open', 'open'] }, (v) => {
      const c = v < 0.35 ? mix3(root, thumb1, v / 0.35) : v < 0.68 ? mix3(thumb1, thumb2, (v - 0.35) / 0.33) : mix3(thumb2, tip, (v - 0.68) / 0.32);
      const r = lerp(0.092, 0.056, v) * (figure.near || v < 1 ? 1 : 0.1) * h * thick * lean;
      const [first, second] = [smooth(0.25, 0.45, v), smooth(0.6, 0.76, v)];
      return { c, front: r, side: r, w: [[`${side}Hand`, 1 - first], [`${side}HandThumb1`, first * (1 - second)], [`${side}HandThumb2`, second]] };
    });
    for (const [name, long] of FINGERS) {
      const first = jointOf(frame, `${side}Hand${name}1`);
      const second = jointOf(frame, `${side}Hand${name}2`);
      const end = along(second, axis, 0.235 * long * h);
      tube(draft, { zone, cols: figure.near ? 9 : 5, rows: figure.near ? 10 : 5, facing: palm, caps: ['open', figure.near ? 'round' : 'open'], swell: (_, v) => (figure.dna.appearance ? 0.011 : 0.006) * h * Math.exp(-(((v - 0.53) / 0.08) ** 2)) }, (v) => {
        const c = v < 0.5 ? mix3(along(first, axis, -0.1 * h), second, v / 0.5) : mix3(second, end, (v - 0.5) / 0.5);
        // Without a cap of its own the last ring closes the tip.
        const r = lerp(0.056, 0.042, v) * (figure.near || v < 0.99 ? 1 : 0.1) * (name === 'Pinky' ? 0.86 : 1) * h * thick * lean;
        const [a, b] = [smooth(0.06, 0.26, v), smooth(0.42, 0.6, v)];
        return { c: add(c, scale(palm, 0.02 * h * v * v)), front: r, side: r, w: [...hand.map(([bone]) => [bone, 1 - a] as const), [`${side}Hand${name}1`, a * (1 - b)], [`${side}Hand${name}2`, b]], shade: lerp(0.8, 1, smooth(0, 0.3, v)) };
      });
    }
    if (!figure.near) closeFingers(figure, side, start);
  }
}
