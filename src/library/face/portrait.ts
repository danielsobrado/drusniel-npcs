import { mix3, scale, add, type Vec3 } from '../vec';
import sampling from '../../config/portrait.generated.json';
import type { NpcDna } from '../NpcDna';
import type { NpcLevel } from '../rig/bones';
import { buildBust, poseBust, type Bust } from './Bust';
import { formOf } from './identity';
import { Net } from './Net';
import { sweep } from './sweep';
import { TUSK_POINTS } from './teeth';

const cache = new WeakMap<NpcDna, { raw: Bust; rest: Bust }>();

export function portraitOf(dna: NpcDna, level: NpcLevel = 'near') {
  const saved = cache.get(dna);
  if (level === 'near' && saved) return saved;
  const form = formOf(dna)!;
  const torn = dna.marks.ear === 'whole' ? 0 : dna.marks.ear === 'tornLeft' ? 1 : -1;
  const raw = buildBust(form.anatomy, { form, level, torn });
  const tusks = raw.parts.find(p => p.part === 'tusk')?.net;
  if (tusks && dna.marks.tusk !== 'whole') {
    const start = dna.marks.tusk === 'brokenLeft' ? 0 : tusks.points.length/2;
    const rings = tusks.points.length/(2*TUSK_POINTS);
    const cut = Math.floor(rings*0.65);
    const edge = tusks.points.slice(start + cut*TUSK_POINTS,start + (cut+1)*TUSK_POINTS);
    const centre = scale(edge.reduce<Vec3>(add,[0,0,0]),1/TUSK_POINTS);
    for (let r = cut+1; r < rings; r++) for (let i = 0; i < TUSK_POINTS; i++) {
      const t = (r-cut)/(rings-cut-1);
      tusks.points[start+r*TUSK_POINTS+i] = mix3(edge[i]!,centre,t);
    }
  }
  const result = { raw, rest: poseBust(raw) };
  if (level === 'near') cache.set(dna, result);
  return result;
}

/** Keep full rings for lip contact, then sample the same silhouette for crowds. */
export function thinTusks(net: Net, level: 'middle' | 'far'): Net {
  const { tuskSides, tuskRings } = sampling[level];
  const out = new Net();
  for (const offset of [0, net.points.length/2]) {
    sweep(tuskSides, tuskRings.map(row => turn => {
      const col = Math.round(turn * TUSK_POINTS / (2*Math.PI)) % TUSK_POINTS;
      return net.points[offset + row * TUSK_POINTS + col]!;
    }), offset === 0, out);
  }
  return out;
}
