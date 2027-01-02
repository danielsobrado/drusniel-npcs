import { expect, it } from 'vitest';
import { ANATOMY_IDS } from '../src/library/face/Anatomy';
import { buildBust } from '../src/library/face/Bust';
import { anatomyOf } from '../src/library/face/vary';
import { cross, dot, normalize, sub } from '../src/library/vec';

/** A fold finer than the mesh turns into teeth: neighbours that face quite different ways, one after another. */
it.each(ANATOMY_IDS)('the folds of an old %s run smoothly from nose to mouth', (race) => {
  for (const id of [undefined, 'p2', 'p5']) {
    const anatomy = anatomyOf(race, { age: 1, ...(id ? { id } : {}) });
    const { nose, mouth } = anatomy;
    const { net } = buildBust(anatomy, { far: true, plain: true }).parts[0]!;
    const { points, triangles } = net;
    const [low, high] = [mouth.at[0] + 0.03, nose.tip[0] + 0.01];
    const across = new Map<string, readonly [number, number, number]>();
    let [sharp, edges] = [0, 0];
    for (let t = 0; t < triangles.length; t += 3) {
      const ids = [triangles[t]!, triangles[t + 1]!, triangles[t + 2]!];
      const [a, b, c] = [points[ids[0]!]!, points[ids[1]!]!, points[ids[2]!]!];
      if (![a, b, c].every(([x, y, z]) => x > nose.wing[0] + nose.wing[1] * 1.3 && x < mouth.half * 1.6 && y > low && y < high && z > 0.1)) continue;
      const facing = normalize(cross(sub(b, a), sub(c, a)));
      for (let k = 0; k < 3; k += 1) {
        const [i, j] = [ids[k]!, ids[(k + 1) % 3]!];
        const other = across.get(`${j},${i}`);
        if (other) {
          edges += 1;
          if (dot(other, facing) < Math.cos(0.45)) sharp += 1;
        }
        across.set(`${i},${j}`, facing);
      }
    }
    expect(edges).toBeGreaterThanOrEqual(20);
    // The side of the nose is always sharp in a few places. Folds with teeth had 22% and more.
    expect(sharp / edges, `${id}: ${sharp} of ${edges}`).toBeLessThan(0.18);
  }
});
