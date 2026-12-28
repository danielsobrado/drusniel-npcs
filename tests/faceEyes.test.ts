import { describe, expect, it } from 'vitest';
import { eyes } from '../src/config/face-motion.generated.json';
import { ANATOMY_IDS } from '../src/library/face/Anatomy';
import { buildBust, poseBust, type Bust } from '../src/library/face/Bust';
import { performanceOf } from '../src/library/face/performance';
import { speech } from '../src/library/face/speech';
import { anatomyOf } from '../src/library/face/vary';
import { NpcMotion, normalizeNpcRecipe, resolveNpc } from '../src/library';
import { slitAt } from '../src/library/face/features';
import { dot, length, normalize, sub, type Vec3 } from '../src/library/vec';

const skin = (bust: Bust) => bust.parts.find(piece => piece.part === 'skin')!.net.points;
const centres = ({ form: { globe: [x, y, z] } }: Bust): Vec3[] => [[x,y,z],[-x,y,z]];

describe.each(ANATOMY_IDS)('%s upper face', race => {
  const head = buildBust(anatomyOf(race, { id: 'eyes', age: 0.8, woman: 0.6 }), { far: true });

  it('keeps lid margins over the cornea and closes both eyes while speaking', () => {
    const gap = [0, 0.35, 0.8, 1].map(blink => {
      const shown = poseBust(head, { blink, surprised: 1, gaze: [0.2, -0.22], ...speech('eyes', 0.1) });
      const points = skin(shown);
      const lining = shown.parts.find(piece => piece.part === 'lining')!.net.points;
      const sum = shown.lids.map(({skin: rows}, side) => {
        const rim = rows.at(-1)!;
        const centre = centres(head)[side]!;
        let height = 0;
        for (let i = 1; i < rim.length / 2; i++) {
          const a = points[rim[i]!]!, b = points[rim[rim.length - i]!]!;
          expect(a).toEqual(lining[rim[i]!]!);
          expect(a[1]).toBeGreaterThanOrEqual(b[1]);
          for (const p of [a, b]) expect(length(sub(p, centre))).toBeGreaterThan(head.form.anatomy.eye.radius * (1 + eyes.cornea));
          if (blink === 1) expect(a).toEqual(b);
          height += a[1] - b[1];
        }
        return height;
      });
      return sum[0]! + sum[1]!;
    });
    expect(gap[0]!).toBeGreaterThan(gap[1]!);
    expect(gap[1]!).toBeGreaterThan(gap[2]!);
    expect(gap[2]!).toBeGreaterThan(0);
    expect(gap[3]).toBe(0);
  });

  it('turns the two pupils onto one point without moving their centres', () => {
    const target: Vec3 = [-1, 0.6, 5];
    const pupils = poseBust(head, { target }).parts.filter(piece => piece.part === 'pupil');
    for (const [i, centre] of centres(head).entries()) {
      const point = pupils[i]!.net.points[0]!;
      const ray = sub(point, centre);
      expect(dot(normalize(ray), normalize(sub(target, centre)))).toBeCloseTo(1, 8);
      expect(length(ray)).toBeCloseTo(head.form.anatomy.eye.radius * (1 + eyes.cornea), 8);
    }
  });

  it('leaves a line where shut lids meet', () => {
    const shown = poseBust(head, { blink: 1 });
    const points = skin(shown);
    for (const [side, { skin: rows }] of shown.lids.entries()) {
      const k = Math.round(rows[0]!.length / 4);
      const [seam, above] = [rows.at(-1)!, rows.at(-2)!].map(row => length(sub(points[row[k]!]!, centres(head)[side]!)));
      expect(above! - seam!).toBeGreaterThan(head.form.anatomy.eye.radius * 0.04);
    }
  });

  it('shows a mood on the mouth, with the lips shut', () => {
    const { anatomy } = head.form;
    const points = skin(poseBust(head));
    const about = (s: number) => {
      const at = slitAt(anatomy, s);
      return points.flatMap((p, i) => length(sub(p, at)) < 0.03 ? [i] : []);
    };
    const [corner, middle] = [about(1), about(0)];
    const drop = (mood: string) => {
      const next = skin(poseBust(head, { [mood]: 1 }));
      const by = (ids: number[]) => ids.reduce((sum, i) => sum + next[i]![1] - points[i]![1], 0) / ids.length;
      return by(middle) - by(corner);
    };
    expect(Math.min(corner.length, middle.length)).toBeGreaterThan(3);
    expect(drop('sad')).toBeGreaterThan(0.008);
    expect(drop('angry')).toBeGreaterThan(0.005);
    expect(drop('pained')).toBeGreaterThan(0.003);
    expect(drop('smile')).toBeLessThan(-0.008);
  });

  it('lifts and lowers the inner brow independently of the teeth', () => {
    const near = buildBust(anatomyOf(race));
    const { brow, eye } = head.form.anatomy;
    const points = skin(poseBust(head));
    const inner = points.flatMap(([x,y,z],i) => Math.abs(x-eye.at[0]+eye.long*0.55)<0.025 && Math.abs(y-brow.y)<0.025 && z > eye.at[2]*0.8 ? [i] : []);
    expect(inner.length).toBeGreaterThan(0);
    for (const name of ['angry','sad','surprised','pained'] as const) {
      const next = skin(poseBust(head, { [name]: 1 }));
      const shift = inner.reduce((sum, i) => sum + next[i]![1]-points[i]![1], 0);
      expect(name === 'angry' ? -shift : shift).toBeGreaterThan(0);
      // Lips and cheeks answer, the neck does not.
      expect(next.every((p, i) => points[i]![1] >= -0.6 || length(sub(p, points[i]!)) < 1e-6)).toBe(true);
      const hard = (bust: Bust) => bust.parts.filter(({ part }) => part === 'tooth' || part === 'gum').map(({ net }) => net.points);
      expect(hard(poseBust(near, { [name]: 1 }))).toEqual(hard(poseBust(near)));
    }
  });
});

it('samples blinks and speech on the body clock and honours explicit silence', () => {
  const id = 'speaker';
  const motion = new NpcMotion(resolveNpc(normalizeNpcRecipe({ npcId: id, race: 'orc', revision: 2 })));
  const state = { clip: 'talk', time: 0.1, gaze: [0.5, 0.1] } as const;
  const sampled = performanceOf(id, motion, state);
  expect(sampled).toMatchObject(speech(id, state.time));
  expect(sampled.blink).toBe(motion.closure(state.time, undefined));
  expect(sampled.gaze![0]).toBeGreaterThan(0);
  expect(performanceOf(id, motion, { ...state, speaking: false }).open).toBeCloseTo(0);
  expect(performanceOf(id, motion, state)).toEqual(sampled);
});
