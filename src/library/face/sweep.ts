import type { Vec3 } from '../vec';
import { Net } from './Net';

/** Rings along an axis, `count` points to each. `turned` puts the skin on the other side; `into` adds to a net there is. */
export function sweep(count: number, rings: readonly ((turn: number) => Vec3)[], turned: boolean, net = new Net()): Net {
  const island = net.points.length;
  const start = island;
  let last: number[] = [];
  for (const ring of rings) {
    const next = Array.from({ length: count }, (_, i) => net.point(ring((i / count) * Math.PI * 2)));
    if (last.length) next.forEach((a, i) => {
      const j = (i + 1) % count;
      if (turned) net.quad(last[j]!, last[i]!, a, next[j]!);
      else net.quad(last[i]!, last[j]!, next[j]!, a);
    });
    last = next;
  }
  net.band(start,count,rings.length,island);
  net.close();
  return net;
}
