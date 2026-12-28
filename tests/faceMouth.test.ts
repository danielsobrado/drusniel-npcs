import { describe, expect, it } from 'vitest';
import { ANATOMY_IDS, type AnatomyId } from '../src/library/face/Anatomy';
import { buildBust, poseBust, type Bust, type BustPart } from '../src/library/face/Bust';
import type { FaceMoves } from '../src/library/face/moves';
import type { Net } from '../src/library/face/Net';
import { speech } from '../src/library/face/speech';
import { anatomyOf, type HeadTraits } from '../src/library/face/vary';

const MOVES: Readonly<Record<string, FaceMoves>> = {
  closed: {}, open: { open: 1 }, speaking: { open: 0.4 }, smile: { smile: 1, open: 0.12 }, round: { round: 1, open: 0.35 }, wide: { wide: 1, open: 0.25 }, snarl: { snarl: 1, open: 0.2 },
  sad: { sad: 1 }, angry: { angry: 1 }, surprised: { surprised: 1, open: 0.42 }, pained: { pained: 1, open: 0.3 }
};
const nets = ({ parts }: Bust, ...wanted: BustPart[]): Net[] => parts.filter(({ part }) => wanted.includes(part)).map(({ net }) => net);

/** How far the worst of `inner` stands before the skin, seen from the front. Where no skin is before it, the mouth is open. */
function poking(skin: Net, inner: readonly Net[], [low, high]: readonly [number, number]): number {
  type Face = readonly [number, number, number, number, number, number, number, number, number, number];
  // By squares, so that a point asks only the skin about it.
  const cells = new Map<number, Face[]>();
  const cell = (v: number): number => Math.floor(v / 0.012);
  const keyOf = (i: number, k: number): number => (i + 1000) * 4096 + k + 2000;
  for (let t = 0; t < skin.triangles.length; t += 3) {
    const [a, b, c] = [skin.points[skin.triangles[t]!]!, skin.points[skin.triangles[t + 1]!]!, skin.points[skin.triangles[t + 2]!]!];
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]);
    // Only what faces forward, about the mouth.
    if (area <= 1e-9 || a[2] <= 0.1 || a[1] <= low || a[1] >= high) continue;
    const face: Face = [...a, ...b, ...c, area];
    const [xs, ys] = [[a[0], b[0], c[0]], [a[1], b[1], c[1]]];
    for (let i = cell(Math.min(...xs)); i <= cell(Math.max(...xs)); i += 1) for (let k = cell(Math.min(...ys)); k <= cell(Math.max(...ys)); k += 1) {
      const key = keyOf(i, k);
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key)!.push(face);
    }
  }
  let worst = -Infinity;
  for (const net of inner) for (const [x, y, z] of net.points) for (const [ax, ay, az, bx, by, bz, cx, cy, cz, area] of cells.get(keyOf(cell(x), cell(y))) ?? []) {
    const v = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / area;
    const w = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / area;
    if (v >= 0 && w >= 0 && v + w <= 1) worst = Math.max(worst, z - (az + v * (bz - az) + w * (cz - az)));
  }
  return worst;
}

describe.each(ANATOMY_IDS)('the mouth of a %s', (race) => {
  it('is made of whole parts, none inside out', () => {
    const bust = buildBust(anatomyOf(race));
    for (const net of nets(bust, 'tooth', 'gum', 'tongue', 'tusk')) expect(net.volume()).toBeGreaterThan(0);
    expect(nets(bust, 'tusk').length).toBe(race === 'orc' ? 1 : 0);
  });

  it('keeps teeth and gums behind the lips, whatever it does', () => {
    const bad: string[] = [];
    const people: Partial<HeadTraits>[] = [{}, { woman: 1, id: 'p1', weight: -1 }, { age: 1, id: 'p2' }, { id: 'p5', weight: 1, age: 0.5 }];
    for (const [i, who] of people.entries()) {
      const head = buildBust(anatomyOf(race, who));
      const [y] = head.form.anatomy.mouth.at;
      const spoken = Object.fromEntries(Array.from({ length: 32 }, (_, k) => [`talking ${k}`, speech(`p${i}`, k * 0.11)]));
      for (const [name, moves] of Object.entries({ ...MOVES, ...(i === 0 ? spoken : {}) })) {
        const bust = poseBust(head, moves);
        const out = poking(nets(bust, 'skin')[0]!, nets(bust, 'tooth', 'gum', 'tongue'), [y - 0.3, y + 0.14]);
        if (out > 0) bad.push(`${i} ${name} ${out.toFixed(4)}`);
      }
    }
    expect(bad).toEqual([]);
    // Tusks do stand before the skin, so the measure can tell.
    const tusked = buildBust(anatomyOf('orc'));
    if (race === 'orc') expect(poking(nets(tusked, 'skin')[0]!, nets(tusked, 'tusk'), [-0.6, -0.1])).toBeGreaterThan(0.02);
  });

  it('opens between the lips and nowhere else', () => {
    const [shut, open] = [{}, { open: 1 }].map((moves) => poseBust(buildBust(anatomyOf(race), { plain: true }), moves).parts[0]!) as [Bust['parts'][number], Bust['parts'][number]];
    const jaw = shut.jaw as readonly number[];
    expect(jaw.every((share) => share >= 0 && share <= 1)).toBe(true);
    const moved = shut.net.points.map((p, i) => Math.hypot(...p.map((v, k) => v - open.net.points[i]![k]!) as [number, number, number]));
    // The chin goes down, the eyes, the nape and the foot of the neck do not move.
    const used = new Set(shut.net.triangles);
    const most = (on: (p: readonly number[]) => boolean): number => Math.max(...moved.filter((_, i) => used.has(i) && on(shut.net.points[i]!)));
    expect(most(([, y, z]) => y! < -0.4 && z! > 0.25)).toBeGreaterThan(0.06);
    expect(most(([, y, z]) => y! > -0.03 && z! > 0.15)).toBeLessThan(0.005);
    // Over the joint before the ear the skin does move, as it does on anybody.
    expect(most(([, y]) => y! > 0.03)).toBeLessThan(0.01);
    expect(most(([, y, z]) => y! < -0.8 || z! < -0.1)).toBeLessThan(0.002);
    // Skin stretches, it does not tear: no edge grows more than the mouth itself opens round its corner.
    const edges: number[] = [];
    for (let t = 0; t < shut.net.triangles.length; t += 3) for (let k = 0; k < 3; k += 1) {
      const [a, b] = [shut.net.triangles[t + k]!, shut.net.triangles[t + ((k + 1) % 3)]!];
      edges.push(Math.hypot(...open.net.points[a]!.map((v, i) => v - open.net.points[b]![i]!) as [number, number, number]) - Math.hypot(...shut.net.points[a]!.map((v, i) => v - shut.net.points[b]![i]!) as [number, number, number]));
    }
    expect(Math.max(...edges)).toBeLessThan(0.035);
  });
});

describe('lips', () => {
  const seam = (race: AnatomyId, moves: FaceMoves): number => {
    const { net, jaw } = buildBust(anatomyOf(race), { plain: true }).parts[0]!;
    const posed = poseBust(buildBust(anatomyOf(race), { plain: true }), moves).parts[0]!.net;
    const shares = jaw as readonly number[];
    // Points of the upper and the lower lip that lie in one place while the mouth is closed.
    const at = new Map<string, number>();
    let gap = 0;
    for (const i of new Set(net.triangles)) {
      const spot = net.points[i]!.map((v) => v.toFixed(6)).join();
      const twin = at.get(spot);
      if (twin !== undefined && shares[twin] !== shares[i]) gap = Math.max(gap, Math.hypot(...posed.points[i]!.map((v, k) => v - posed.points[twin]![k]!) as [number, number, number]));
      at.set(spot, i);
    }
    return gap;
  };

  it('stay shut in a smile and part when the jaw drops', () => {
    for (const race of ANATOMY_IDS) {
      expect(seam(race, { smile: 1 })).toBeLessThan(1e-9);
      for (const mood of ['round', 'sad', 'angry', 'surprised']) expect(seam(race, { [mood]: 1 }), mood).toBeLessThan(1e-9);
      expect(seam(race, { open: 1 })).toBeGreaterThan(0.08);
      expect(seam(race, { snarl: 1 })).toBeGreaterThan(0.01);
    }
  });
});
