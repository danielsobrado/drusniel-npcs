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
  const shaped = tusks && form.realistic && level !== 'far'
    ? { ...raw, parts:[...raw.parts,{ part:'gum' as const, net:collars(tusks, level==='near'), jaw:1 }] } : raw;
  const result = { raw:shaped, rest:poseBust(shaped) };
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

function collars(tusks:Net,near:boolean):Net {
  const out=new Net();
  const count=near?TUSK_POINTS:6;
  for (const offset of [0,tusks.points.length/2]) {
    const ring=(n:number)=>tusks.points.slice(offset+n*TUSK_POINTS,offset+(n+1)*TUSK_POINTS);
    const a=ring(3), b=ring(4);
    const centre=(row:Vec3[])=>scale(row.reduce<Vec3>(add,[0,0,0]),1/TUSK_POINTS);
    const low=centre(a), high=centre(b);
    const samples=near ? [[0,1.24],[.3,1.19],[.7,1.09],[1,1.01]] : [[0,1.24],[1,1.01]];
    sweep(count,samples.map(pair=>turn=>{
      const t=pair[0]!*0.8;
      const i=Math.round(turn*TUSK_POINTS/(2*Math.PI))%TUSK_POINTS;
      const p=mix3(mix3(low,high,t),mix3(a[i]!,b[i]!,t),pair[1]!);
      return [p[0],p[1]-(t===0?.006:0),p[2]];
    }),offset===0,out);
  }
  return out;
}
