import { describe, expect, it } from 'vitest';
import { buildBust, poseBust, type Bust, type BustPart } from '../src/library/face/Bust';
import type { Net } from '../src/library/face/Net';
import { speech } from '../src/library/face/speech';
import { anatomyOf } from '../src/library/face/vary';

const nets = ({ parts }: Bust, ...wanted: BustPart[]): Net[] => parts.filter(({ part }) => wanted.includes(part)).map(({ net }) => net);

describe('an O', () => {
  it('is about as high as it is wide', () => {
    for (const race of ['human', 'elf', 'darkElf', 'dwarf', 'goblin'] as const) {
      const head = buildBust(anatomyOf(race), { plain: true });
      const { net, jaw } = head.parts[0]!;
      const posed = poseBust(head, { round: 1, open: 0.45 }).parts[0]!.net;
      const spots = new Map<string, number>();
      const seam: number[] = [];
      for (const i of new Set(net.triangles)) {
        const spot = net.points[i]!.map((v) => v.toFixed(6)).join();
        const twin = spots.get(spot);
        if (twin !== undefined && (jaw as readonly number[])[twin] !== (jaw as readonly number[])[i]) seam.push(i, twin);
        spots.set(spot, i);
      }
      const size = (k: 0 | 1): number => Math.max(...seam.map((i) => posed.points[i]![k])) - Math.min(...seam.map((i) => posed.points[i]![k]));
      expect(size(1) / size(0), race).toBeGreaterThan(0.75);
      expect(size(1) / size(0), race).toBeLessThan(1.4);
    }
  });
});

describe('talk', () => {
  const frames = Array.from({ length: 900 }, (_, i) => speech('anna', i / 60));

  it('opens, closes, and never jumps', () => {
    expect(Math.max(...frames.map(({ open }) => open))).toBeGreaterThan(0.4);
    expect(frames.filter(({ open }) => open < 0.02).length).toBeGreaterThan(90);
    for (const key of ['open', 'round', 'wide'] as const) frames.forEach((frame, i) => {
      expect(frame[key]).toBeGreaterThanOrEqual(0);
      expect(frame[key]).toBeLessThanOrEqual(1.1);
      if (i > 0) expect(Math.abs(frame[key] - frames[i - 1]![key])).toBeLessThan(0.17);
    });
  });

  it('is the same every time, and not the same for everybody', () => {
    expect(speech('anna', 1.23)).toEqual(speech('anna', 1.23));
    expect(frames).not.toEqual(Array.from({ length: 900 }, (_, i) => speech('berta', i / 60)));
  });
});

describe('a head for a few steps away', () => {
  it('keeps its tusks and leaves out what nobody sees', () => {
    const count = (bust: Bust): number => bust.parts.reduce((sum, { net }) => sum + net.triangles.length / 3, 0);
    const [near, far] = [buildBust(anatomyOf('orc')), buildBust(anatomyOf('orc'), { far: true })];
    expect(nets(far, 'tooth', 'gum', 'tongue')).toEqual([]);
    expect(nets(far, 'tusk').length).toBe(1);
    expect(count(far)).toBeLessThan(count(near) * 0.72);
  });
});
