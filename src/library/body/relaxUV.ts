import { boundaryOf, pinCrossings } from './uvBoundary';
import { unwrap } from '../../config/materials.generated.json';
export interface Patch { position:number[]; uv:number[]; index:number[] }

interface Edge { a:number; b:number; along:number; high:number; sign:number; area:number }

/** Minimize the sum of directional stretch and its reciprocal, guarding the winding and open boundaries. */
export function relaxUV({position:p,uv,index}:Patch):void {
  const edges:Edge[][]=Array.from({length:p.length/3},()=>[]);
  const distance2=(a:number,b:number)=>(p[3*a]!-p[3*b]!)**2+(p[3*a+1]!-p[3*b+1]!)**2+(p[3*a+2]!-p[3*b+2]!)**2;
  for(let t=0;t<index.length;t+=3) for(let j=0;j<3;j++){
    const i=index[t+j]!, a=index[t+(j+1)%3]!, b=index[t+(j+2)%3]!;
    const base=distance2(a,b);
    const along=(distance2(a,i)+base-distance2(b,i))/(2*base);
    const high=Math.sqrt(Math.max(1e-8,distance2(a,i)/base-along*along));
    const area=((uv[2*b]!-uv[2*a]!)*(uv[2*i+1]!-uv[2*a+1]!)-(uv[2*b+1]!-uv[2*a+1]!)*(uv[2*i]!-uv[2*a]!));
    edges[i]!.push({a:2*a,b:2*b,along,high,sign:Math.sign(area),area});
  }
  const boundary = boundaryOf(edges,0);
  const pinned = new Set<number>();
  const saved = new Float64Array(edges.length*2);
  for(let pass=0;pass<unwrap.iterations;pass++){
    for (let j=0; j<saved.length; j++) saved[j]=uv[j]!;
    let change=0;
    for(let k=0;k<edges.length;k++){
      if(pinned.has(2*k))continue;
      const i=2*k, x=uv[i]!, y=uv[i+1]!;
      let gx=0,gy=0,xx=0,xy=0,yy=0;
      const ring=edges[k]!;
      for(const {a,b,along,high,sign} of ring){
        // Project onto the unnormalised edge. Its length cancels from the stretch ratio.
        const u=uv[b]!-uv[a]!, v=uv[b+1]!-uv[a+1]!, length2=u*u+v*v;
        const s=(x-uv[a]!)*u+(y-uv[a+1]!)*v-along*length2;
        const h=sign*((y-uv[a+1]!)*u-(x-uv[a]!)*v);
        const ideal=length2*high;
        const r=s/h, q=(s*s+ideal*ideal)/(h*h);
        const w=1/(ideal*h);
        gx+=w*(2*s*u-sign*h*(1-q)*v);
        gy+=w*(2*s*v+sign*h*(1-q)*u);
        xx+=2*w*(u*u+2*sign*r*u*v+q*v*v);
        xy+=2*w*((1-q)*u*v-sign*r*(u*u-v*v));
        yy+=2*w*(v*v-2*sign*r*u*v+q*u*u);
      }
      const det=xx*yy-xy*xy;
      if(!(det>0))continue;
      const sx=(xy*gy-yy*gx)/det, sy=(xy*gx-xx*gy)/det;
      let step=unwrap.damping;
      for(const {a,b,area} of ring){
        const dx=uv[b]!-uv[a]!,dy=uv[b+1]!-uv[a+1]!;
        const local=dx*(y-uv[a+1]!)-dy*(x-uv[a]!);
        const ratio=(dx*sy-dy*sx)/local;
        if(ratio<0) {
          const limit = Math.max(unwrap.minimumAreaRatio,unwrap.areaFloor*area/local);
          step=Math.min(step,Math.max(0,(limit-1)/ratio));
        }
      }
      if(!Number.isFinite(step*(sx+sy)))continue;
      uv[i]=x+step*sx;
      uv[i+1]=y+step*sy;
      change=Math.max(change,step*Math.max(Math.abs(sx),Math.abs(sy)));
    }
    if (pinCrossings(boundary,uv,pinned)) {
      for (let j=0; j<saved.length; j++) uv[j]=saved[j]!;
      continue;
    }
    if(change<unwrap.tolerance)break;
  }
}
