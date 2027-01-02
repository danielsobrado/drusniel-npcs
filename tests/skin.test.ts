import { expect, it } from 'vitest';
import { RELIEF, SPREAD, scattered } from '../src/library/three/skinScatter';
import skin from '../src/config/skin.generated.json';

it('spreads red light farthest and hides pores most in red', () => {
  for (const c of [1, 2, 3]) expect(skin.profile.reduce((sum, row) => sum + row[c]!, 0)).toBeCloseTo(1, 2);
  expect(SPREAD[0]).toBeGreaterThan(SPREAD[1] * 3);
  expect(SPREAD[1]).toBeGreaterThan(SPREAD[2]);
  expect(RELIEF[0]).toBeLessThan(RELIEF[1]);
  expect(RELIEF[1]).toBeLessThan(RELIEF[2]);
  expect(RELIEF[2]).toBeLessThan(1);
});

it('is plain paint without spread, and lets light past the edge of a shadow with it', () => {
  for (const cosine of [-1, -0.3, 0, 0.4, 1]) expect(scattered(cosine, 0)).toBeCloseTo(Math.max(0, cosine), 9);
  expect(scattered(-0.1, 0.25)).toBeGreaterThan(scattered(-0.1, 0.05));
  // A cosine truly blurred over the same angle is the yardstick.
  for (const soft of [0.05, 0.15, 0.25]) for (let a = 0; a <= Math.PI; a += 0.1) {
    let sum = 0, all = 0;
    for (let x = -4; x <= 4; x += 0.02) { const w = Math.exp(-x * x / 2); sum += w * Math.max(0, Math.cos(a + x * soft)); all += w; }
    expect(Math.abs(scattered(Math.cos(a), soft) - sum / all)).toBeLessThan(0.05);
  }
});
