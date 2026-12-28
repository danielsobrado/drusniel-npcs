import { describe, expect, it } from 'vitest';
import { ANATOMIES, type AnatomyId } from '../src/library/face/Anatomy';
import { anatomyOf } from '../src/library/face/vary';
import { buildBust } from '../src/library/face/Bust';
import { FaceForm } from '../src/library/face/FaceForm';
import { buildHeadNet } from '../src/library/face/faceNet';

const IDS = Object.keys(ANATOMIES) as AnatomyId[];
const reach = (points: readonly (readonly number[])[]): number => Math.max(...points.map(([x]) => x!)) - Math.min(...points.map(([x]) => x!));

/** The measures of docs/orc-goblin-art-direction.md, in face widths and heads. */
function measure(id: AnatomyId) {
  const anatomy = ANATOMIES[id];
  const { form, parts } = buildBust(anatomy);
  const { mouth: { at: [slit], half, upper, lower }, nose: { tip } } = anatomy;
  const face = reach(parts[0]!.net.points.filter(([, y]) => y > -0.35 && y < 0.1));
  const lip = form.before(0, slit + upper * 0.5)[2];
  return {
    ears: reach(parts.flatMap(({ part, net }) => (part === 'ear' ? net.points : []))) / face,
    mouth: (half * 2) / face, bite: form.before(0, slit - lower * 0.5)[2] - lip, nose: form.before(0, tip[0])[2] - lip
  };
}
const within = (value: number, low: number, high: number, what: string): void => {
  expect(value, what).toBeGreaterThanOrEqual(low);
  expect(value, what).toBeLessThanOrEqual(high);
};

describe.each(IDS)('the looped head of a %s', (id) => {
  const form = new FaceForm(ANATOMIES[id]);
  const { net, skin } = buildHeadNet(form);

  it('has one skin with a single open edge, at the neck', () => {
    const edges = new Map<string, number>();
    for (let i = 0; i < net.triangles.length; i += 3) for (let k = 0; k < 3; k += 1) {
      const [a, b] = [net.triangles[i + k]!, net.triangles[i + ((k + 1) % 3)]!];
      edges.set(`${a}>${b}`, (edges.get(`${a}>${b}`) ?? 0) + 1);
    }
    // Every edge once each way: nothing is torn, doubled or turned inside out.
    expect([...edges.values()].every((count) => count === 1)).toBe(true);
    // A nostril ends in points that all lie on one spot.
    const long = (edge: string): boolean => { const [a, b] = edge.split('>').map((i) => net.points[Number(i)]!); return a!.some((v, k) => Math.abs(v - b![k]!) > 1e-6); };
    const open = [...edges.keys()].filter((edge) => !edges.has(edge.split('>').reverse().join('>')) && long(edge)).flatMap((edge) => edge.split('>').map((i) => net.points[Number(i)]!));
    // The slits: lips meet, and lids end behind the ball.
    const loose = open.filter(([x, y, z]) => y > -0.85 && Math.hypot(Math.abs(x) - form.globe[0], y - form.globe[1], z - form.globe[2]) > ANATOMIES[id].eye.radius * 1.8 && Math.abs(y - ANATOMIES[id].mouth.at[0]) > 0.02);
    expect(loose).toEqual([]);
  });

  it('lies on its form, with hardly a cell folded over', () => {
    expect(net.points.flat().every(Number.isFinite)).toBe(true);
    let folded = 0;
    for (let i = 0; i < skin; i += 3) if (net.worstFacing((p) => form.normal(p), i, i + 3) < 0) folded += 1;
    expect(folded / (skin / 3)).toBeLessThan(0.001);
  });

  it('is the same on both sides and every time', () => {
    expect(buildHeadNet(form).net.points).toEqual(net.points);
    for (const x of [0.05, 0.13, 0.2]) expect(form.before(-x, -0.1)[2]).toBeCloseTo(form.before(x, -0.1)[2], 6);
  });
});

describe('people in clay', () => {
  it('fold no more than the middle of their race, whoever they are', () => {
    const bad: string[] = [];
    for (const [k, race] of IDS.entries()) for (let i = 0; i < 6; i += 1) {
      const form = new FaceForm(anatomyOf(race, { id: `p${i}`, woman: i % 2, age: ((i + k) % 3) / 2, weight: ((i + k) % 5) / 2 - 1 }));
      const { net, skin } = buildHeadNet(form);
      expect(net.points.flat().every(Number.isFinite)).toBe(true);
      let folded = 0;
      for (let t = 0; t < skin; t += 3) if (net.worstFacing((p) => form.normal(p), t, t + 3) < 0) folded += 1;
      if (folded / (skin / 3) > 0.008) bad.push(`${race} p${i}: ${folded}`);
    }
    expect(bad).toEqual([]);
  });

  it('stay who they are, and differ from one another', () => {
    const one = anatomyOf('human', { id: 'anna', woman: 1 });
    expect(anatomyOf('human', { id: 'anna', woman: 1 })).toEqual(one);
    expect(anatomyOf('human', { id: 'berta', woman: 1 }).nose.tip).not.toEqual(one.nose.tip);
    // Years change skin and cartilage, never the bones.
    const old = anatomyOf('human', { id: 'anna', woman: 1, age: 1 });
    expect(old.skull).toEqual(one.skull);
    expect(old.eye.at).toEqual(one.eye.at);
    expect(old.jaw).toEqual(one.jaw);
    expect(old.mouth.upper).toBeLessThan(one.mouth.upper);
    expect(anatomyOf('human')).toEqual(ANATOMIES.human);
  });
});

describe('two sides of a face', () => {
  const skin = (id?: string) => buildBust(anatomyOf('orc', id === undefined ? {} : { id })).parts[0]!.net.points;
  const apart = (points: readonly (readonly number[])[], on: (p: readonly number[]) => boolean): number => {
    const right = points.filter((p) => p[0]! > 0.01 && on(p));
    const left = points.filter((p) => p[0]! < -0.01);
    return Math.max(...right.map(([x, y, z]) => Math.min(...left.map((q) => Math.hypot(q[0]! + x!, q[1]! - y!, q[2]! - z!)))));
  };
  const face = (p: readonly number[]): boolean => p[2]! > 0.25 && p[1]! < 0.12 && p[1]! > -0.4;

  it('match in the middle of a race and differ a little in a person', () => {
    expect(apart(skin(), face)).toBeLessThan(1e-9);
    const person = apart(skin('p0'), face);
    expect(person).toBeGreaterThan(0.001);
    expect(person).toBeLessThan(0.03);
    // The skull stays even.
    expect(apart(skin('p0'), (p) => p[2]! < 0)).toBeLessThan(1e-9);
  });
});

describe('races in clay', () => {
  it('keep to the shapes the plan sets for them', () => {
    const [human, elf, orc, goblin] = (['human', 'darkElf', 'orc', 'goblin'] as const).map(measure) as [ReturnType<typeof measure>, ReturnType<typeof measure>, ReturnType<typeof measure>, ReturnType<typeof measure>];
    within(orc.ears, 1.3, 1.65, 'orc ears');
    within(goblin.ears, 1.7, 2.2, 'goblin ears');
    within(orc.mouth, 0.41, 0.53, 'orc mouth');
    within(goblin.mouth, 0.31, 0.39, 'goblin mouth');
    within(orc.bite, 0.035, 0.07, 'orc bite');
    within(goblin.bite, -0.02, 0.012, 'goblin bite');
    within(orc.nose, 0.065, 0.105, 'orc nose');
    within(goblin.nose, 0.105, 0.165, 'goblin nose');
    // Dark elves have a point, not blades.
    within(elf.ears, human.ears, human.ears * 1.2, 'dark elf ears');
  });
});
