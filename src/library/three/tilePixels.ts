import { tile } from '../../config/materials.generated.json';

const byte = (x:number) => Math.round(Math.max(0,Math.min(1,x))*255);
const tau = 2*Math.PI;
const hash = (x:number,y:number) => {
  const n=tile.cells;
  let a = Math.imul((x+n)%n,374761393) ^ Math.imul((y+n)%n,668265263) ^ tile.seed;
  a = Math.imul(a ^ (a >>> 13),1274126177);
  return ((a ^ (a >>> 16)) >>> 0)/4294967296;
};

export function tileRow(a:Uint8Array,b:Uint8Array,n:number,y:number): void {
  for(let x=0;x<n;x++){
    const u=(x+0.5)/n, v=(y+0.5)/n, i=(y*n+x)*4;
    const px=u*tile.cells, py=v*tile.cells;
    let dx=0,dy=0,d=Infinity;
    for(let cy=Math.floor(py)-1;cy<=Math.floor(py)+1;cy++) for(let cx=Math.floor(px)-1;cx<=Math.floor(px)+1;cx++){
      const ex=px-cx-0.15-0.7*hash(cx,cy), ey=py-cy-0.15-0.7*hash(cx+7,cy+13);
      if(ex*ex+ey*ey<d){ dx=ex; dy=ey; d=dx*dx+dy*dy; }
    }
    const pore=Math.exp(-d*16), slope=-32*tile.relief/tile.spacing*pore;
    const len=Math.sqrt(1+slope*slope*d);
    const tint=Math.sin(tau*(3*u+2*v)+Math.sin(tau*5*v))*Math.cos(tau*(u-3*v));
    const thread=Math.sin(tau*32*u)*Math.cos(tau*32*v);
    a[i]=byte(0.5+0.5*dx*slope/len);
    a[i+1]=byte(0.5+0.5*dy*slope/len);
    a[i+2]=byte(0.54+0.13*pore-0.05*tint);
    a[i+3]=byte(1-tile.cavity*pore);
    b[i]=byte(0.5+0.23*tint-0.24*pore);
    b[i+1]=byte(0.4+0.2*tint-0.18*pore);
    b[i+2]=byte(0.5+0.45*Math.sin(tau*51*u+Math.sin(tau*(2*v+3*u))));
    b[i+3]=byte(0.5+0.45*thread);
  }
}

/** Box filtering keeps tile boundaries periodic. Return lost normal variance to roughness. */
export function reduceTile(src:Uint8Array,n:number,normal:boolean): Uint8Array<ArrayBuffer> {
  const dst=new Uint8Array(n*n);
  for(let y=0;y<n;y+=2) for(let x=0;x<n;x+=2){
    const i=4*(y*n+x), j=y*n+x*2;
    let sx=0,sy=0,sz=0,r=0,w=0;
    for(const k of [i,i+4,i+n*4,i+n*4+4]){
      const a=src[k]!/255,b=src[k+1]!/255,c=src[k+2]!/255;
      sx+=normal ? a*2-1 : a;
      sy+=normal ? b*2-1 : b;
      sz+=normal ? Math.sqrt(Math.max(0,1-(a*2-1)**2-(b*2-1)**2)) : c;
      r+=c*c;
      w+=src[k+3]!;
    }
    const len=Math.hypot(sx,sy,sz)||1;
    dst[j]=byte(normal ? 0.5+sx/(2*len) : sx/4);
    dst[j+1]=byte(normal ? 0.5+sy/(2*len) : sy/4);
    dst[j+2]=byte(normal ? Math.sqrt(Math.max(0,r/4+tile.variance*(1-len/4))) : sz/4);
    dst[j+3]=Math.round(w/4);
  }
  return dst;
}

export interface Mip { data: Uint8Array<ArrayBuffer>; width:number; height:number }
export interface PixelPair { surface:Mip[]; detail:Mip[] }

function chain(data:Uint8Array<ArrayBuffer>, size:number, normal:boolean):Mip[] {
  const levels = [{data,width:size,height:size}];
  while (size>1) {
    data = reduceTile(data,size,normal);
    size /= 2;
    levels.push({data,width:size,height:size});
  }
  return levels;
}

export function pixels(a:Uint8Array<ArrayBuffer>, b:Uint8Array<ArrayBuffer>, size:number):PixelPair {
  return {surface:chain(a,size,true),detail:chain(b,size,false)};
}
