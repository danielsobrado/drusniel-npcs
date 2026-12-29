import { add, clamp, normalize, cross, scale, smooth, type Vec3 } from '../vec';
import type { FaceForm } from './FaceForm';
import { Net } from './Net';
import portrait from '../../config/portrait.generated.json';
import type { NpcLevel } from '../rig/bones';

/** From the bowl to the rim, and over it to the back: how far out, and which side. */
const RINGS: readonly (readonly [out: number, back: number])[] = [
  [0.14, 0], [0.28, 0], [0.4, 0], [0.5, 0], [0.6, 0], [0.7, 0], [0.79, 0], [0.87, 0], [0.94, 0], [0.985, 0.15], [1, 0.5], [0.975, 0.9], [0.9, 1], [0.75, 1], [0.5, 1], [0.25, 1]
];

/** One ear as a leaf of cartilage: a rolled rim, the ridge that forks within it, a deep bowl and a lobe. */
export function buildEar(form: FaceForm, sign: 1 | -1, level?: NpcLevel, torn = false): Net {
  const ROUND = !level ? 40 : form.dialogue && level==="near" ? 32 : portrait[level].ear;
  const rings = !level ? RINGS : portrait[level].cartilage.map(i => RINGS[i]!);
  const { size: [tall, broad], point, lean, flare } = form.anatomy.ear;
  const net = new Net();
  const root = form.cast(normalize([1, -0.22, -0.07]));
  const back: Vec3 = normalize([Math.sin(flare), 0.06, -Math.cos(flare)]);
  const up: Vec3 = normalize([0.1 + lean * 0.32, 1, -0.16 - lean * 0.1]);
  const out = normalize(cross(up, back));
  const facing = out[0] < 0 ? scale(out, -1) : out;
  // The point leaves the rim up and back, the more so the more the ear leans.
  const tip = 1.32 - lean * 0.42;
  const rim = (a: number): [number, number] => {
    const [s, t] = [Math.cos(a), Math.sin(a)];
    const egg = 1 / Math.hypot(s / (broad * (0.5 + 0.09 * t)), t / (tall * 0.5));
    const away = Math.abs(Math.atan2(Math.sin(a - tip), Math.cos(a - tip)));
    const reach = egg + point * (0.62 * Math.exp(-away / 0.2) + 0.38 * Math.exp(-((away / 0.55) ** 2)));
    const nick = torn ? 1 - 0.26 * Math.exp(-(((a - tip - 0.5) / 0.19) ** 2)) : 1;
    return [s * reach * nick, t * reach * nick];
  };
  const at = (a: number, [far, behind]: readonly [number, number]): Vec3 => {
    const [s, t] = rim(a);
    // Rings of the bowl lie forward and low, not about the middle of the leaf.
    const [x, y] = [s * far - broad * 0.06 * (1 - far), t * far - tall * 0.07 * (1 - far)];
    const rear = smooth(-0.35, 0.35, Math.cos(a));
    const high = smooth(-0.75, -0.1, Math.sin(a));
    const roll = 0.016 * Math.exp(-(((far - 0.92) / 0.075) ** 2)) * Math.max(rear, smooth(0.3, 0.8, Math.sin(a))) * high;
    const gutter = -0.007 * Math.exp(-(((far - 0.76) / 0.08) ** 2)) * high * rear;
    const fork = 1 - 0.55 * Math.exp(-(((a - 1.25) / 0.22) ** 2));
    const ridge = 0.013 * Math.exp(-(((far - 0.58) / 0.1) ** 2)) * Math.max(rear, 0.35 * high) * high * fork;
    const bowl = -0.03 * smooth(0.48, 0.2, far);
    const flap = 0.014 * Math.exp(-(((a - Math.PI) / 0.34) ** 2) - ((far - 0.5) / 0.16) ** 2);
    const front = roll + gutter + ridge + bowl + flap + 0.006;
    const rearward = -0.013 - 0.026 * smooth(0.7, 0.2, far);
    const lift = front * (1 - behind) + rearward * behind;
    // It is hollow like a leaf, and its point bends forward.
    const curl = 0.1 * (x * x + y * y) - 0.02 * clamp((y - tall * 0.5) / Math.max(0.05, point));
    const p = add(add(add(root, scale(back, x + broad * 0.3)), scale(up, y)), scale(facing, lift + curl - 0.004));
    return [p[0] * sign, p[1], p[2]];
  };
  // A sample always lies on the tip, even on the smallest silhouette.
  const offset = level ? tip - Math.round(tip * ROUND / (2*Math.PI)) * (2*Math.PI / ROUND) : 0;
  const middle = net.point(at(0, [0.001, 0]));
  let last: number[] = [];
  for (const ring of rings) {
    const next = Array.from({ length: ROUND }, (_, i) => net.point(at((i / ROUND) * Math.PI * 2 + offset, ring)));
    next.forEach((a, i) => {
      const b = next[(i + 1) % ROUND]!;
      // Seen from outside on the side of positive x, `back` lies to the right and `up` above.
      if (last.length === 0) net.triangle(...(sign > 0 ? [middle, a, b] : [middle, b, a]) as [number, number, number]);
      else if (sign > 0) net.quad(last[i]!, a, b, last[(i + 1) % ROUND]!);
      else net.quad(a, last[i]!, last[(i + 1) % ROUND]!, b);
    });
    last = next;
  }
  net.layout[middle] = { u:0, v:0, island:0, period:0 };
  rings.forEach(([radius, back], row) => {
    for (let i=0; i<ROUND; i++) {
      const id = 1+row*ROUND+i;
      const [x,y] = rim((i/ROUND)*2*Math.PI+offset);
      net.layout[id] = { u:x*radius, v:y*radius, island:0, period:0 };
      if (back >= 0.5) net.reverse[id] = [-x*radius,y*radius];
    }
  });
  net.close();
  return net;
}
