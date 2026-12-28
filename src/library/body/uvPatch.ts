import { unwrap } from '../../config/materials.generated.json';
import type { Vertex } from './MeshDraft';
import { relaxUV, type Patch } from './relaxUV';

export interface Corner { point:number; u:number; v:number }
export interface Island extends Patch { source:number[]; width:number; height:number; bad:number[] }

/** Compare the sum of singular value ratios to the target without forming an inverse matrix. */
function distortion({position:p,index,uv}:Patch):number[] {
  const limit = unwrap.secondaryStretch + 1/unwrap.secondaryStretch;
  const bad:number[] = [];
  for (let t=0;t<index.length;t+=3) {
    const a=index[t]!, b=index[t+1]!, c=index[t+2]!;
    let ee=0,ef=0,ff=0;
    for (let k=0;k<3;k++) {
      const e=p[3*b+k]!-p[3*a+k]!, f=p[3*c+k]!-p[3*a+k]!;
      ee+=e*e;
      ef+=e*f;
      ff+=f*f;
    }
    const u=uv[2*b]!-uv[2*a]!, v=uv[2*b+1]!-uv[2*a+1]!;
    const x=uv[2*c]!-uv[2*a]!, y=uv[2*c+1]!-uv[2*a+1]!;
    const trace=ff*(u*u+v*v)+ee*(x*x+y*y)-2*ef*(u*x+v*y);
    if (trace>limit*Math.sqrt(Math.max(0,ee*ff-ef*ef))*Math.abs(u*y-v*x)) bad.push(t);
  }
  return bad;
}

/** Add a longitudinal seam only when it reduces the number of overstretched triangles. */
export function unwrapPatch(corners:Corner[], sample:(i:number)=>Vertex, scale:number, relax:boolean, split:boolean, depth=0):Island[] {
  const patch:Island = {source:[],uv:[],position:[],index:[],width:0,height:0,bad:[]};
  const {source,uv,index,position} = patch;
  const used = new Map<string,number>();
  for (const {point,u,v} of corners) {
    const key = point+'/'+u;
    let id = used.get(key);
    if (id===undefined) {
      id=source.length;
      used.set(key,id);
      source.push(point);
      position.push(...sample(point).p);
      uv.push(u*scale,v*scale);
    }
    index.push(id);
  }
  if (relax) relaxUV(patch);
  if (split) patch.bad = distortion(patch);
  if (depth<unwrap.seamDepth && patch.bad.length>index.length/3*unwrap.outlierShare) {
    const columns = [...new Set(corners.map(c=>c.u))].sort((a,b)=>a-b);
    if (columns.length>2) {
      const cut = columns[Math.floor(columns.length/2)]!;
      const left:Corner[]=[], right:Corner[]=[];
      for (let i=0;i<corners.length;i+=3) {
        const a=corners[i]!, b=corners[i+1]!, c=corners[i+2]!;
        (Math.max(a.u,b.u,c.u)<=cut ? left : right).push(a,b,c);
      }
      if (left.length && right.length) {
        const parts = [left,right].flatMap(side=>unwrapPatch(side,sample,scale,relax,split,depth+1));
        if (parts.reduce((sum,part)=>sum+part.bad.length,0)<patch.bad.length) return parts;
      }
    }
  }
  let x=Infinity, y=Infinity;
  for (let i=0;i<uv.length;i+=2) {
    x=Math.min(x,uv[i]!);
    y=Math.min(y,uv[i+1]!);
  }
  for (let i=0;i<uv.length;i+=2) {
    uv[i]! -= x;
    uv[i+1]! -= y;
    patch.width=Math.max(patch.width,uv[i]!);
    patch.height=Math.max(patch.height,uv[i+1]!);
  }
  return [patch];
}
