import type { NpcMesh } from '../NpcMesh';

/** Detect missed surface samples before dilation can hide them. Limit retries to four quadrants. */
export function missingSamples(raw:Uint8Array, size:number, uv:Float32Array, index:NpcMesh['index']) {
  const quadrants = new Map<number, Set<number>>();
  const stride = raw.length/size;
  for (let i=0; i<index.length; i+=3) {
    const a=2*index[i]!, b=2*index[i+1]!, c=2*index[i+2]!;
    const x=Math.floor((uv[a]!+uv[b]!+uv[c]!)*size/3);
    const y=Math.floor((uv[a+1]!+uv[b+1]!+uv[c+1]!)*size/3);
    if (raw[y*stride+4*x+3]) continue;
    const quarter = Number(x>=size/2)+2*Number(y>=size/2);
    if (!quadrants.has(quarter)) quadrants.set(quarter,new Set());
    quadrants.get(quarter)!.add(y*size+x);
  }
  return quadrants;
}

const decode = (x:number) => x<=0.04045 ? x/12.92 : ((x+0.055)/1.055)**2.4;
const encode = (x:number) => x<=0.0031308 ? 12.92*x : 1.055*x**(1/2.4)-0.055;

/** Resolve only covered samples. The other map channels are linear except perceptual roughness. */
export function recoverSamples(raw:Uint8Array, samples:Uint8Array, size:number, ids:Set<number>, pass:number):number {
  const stride = raw.length/size, pitch = samples.length/size;
  const color = pass===0 || pass===3, normal = pass===2;
  let missed = 0;
  for (const id of ids) {
    const x=id%size, y=Math.floor(id/size);
    const from = (2*y%size)*pitch+(2*x%size)*4;
    const to = y*stride+x*4;
    let r=0, g=0, b=0, count=0;
    for (const at of [from,from+4,from+pitch,from+pitch+4]) {
      if (!samples[at+3]) continue;
      const a=samples[at]!/255, h=samples[at+1]!/255, c=samples[at+2]!/255;
      r+=color ? decode(a) : normal ? a-0.5 : a;
      g+=color ? decode(h) : normal ? h-0.5 : h*h;
      b+=color ? decode(c) : normal ? c-0.5 : c;
      count++;
    }
    if (!count) { missed++; continue; }
    const length = Math.hypot(r,g,b) || 1;
    const pack = (v:number,rough=false) => Math.round(255*(color ? encode(v/count) :
      normal ? 0.5+0.5*v/length : rough ? Math.sqrt(v/count) : v/count));
    raw.set([pack(r),pack(g,true),pack(b),255],to);
  }
  return missed;
}
