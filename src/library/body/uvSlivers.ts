import { unwrap } from '../../config/materials.generated.json';
import type { Island } from './uvPatch';

type Layout = Pick<Island,'source'|'index'|'width'|'height'|'uv'>;

/** Develop narrow folds across a common edge when a regular ring layout still stretches. */
export function* developFolds(patch:Island):Generator<Layout> {
  const {bad,index,source,position:p,uv} = patch;
  if (bad.length<=index.length/3*unwrap.outlierShare) {
    yield patch;
    return;
  }
  const rejected = new Set(bad);
  const kept:Layout = {source:[],index:[],uv:[],width:patch.width,height:patch.height};
  const ids = new Map<number,number>();
  for (let t=0;t<index.length;t+=3) if (!rejected.has(t)) {
    for (let j=0;j<3;j++) {
      const i=index[t+j]!;
      if (!ids.has(i)) {
        ids.set(i,kept.source.length);
        kept.source.push(source[i]!);
        kept.uv.push(uv[i*2]!,uv[i*2+1]!);
      }
      kept.index.push(ids.get(i)!);
    }
  }
  if (kept.index.length) yield kept;

  const edge = (a:number,b:number) => a*source.length+b;
  const neighbours = new Map<number,number>();
  const point = (t:number,j:number) => index[t+j%3]!;
  for (const t of bad) for (let j=0;j<3;j++) neighbours.set(edge(point(t,j),point(t,j+1)),t+j);
  const length = (a:number,b:number) => Math.hypot(p[a*3]!-p[b*3]!,p[a*3+1]!-p[b*3+1]!,p[a*3+2]!-p[b*3+2]!);
  for (const t of bad) {
    if (!rejected.delete(t)) continue;
    let side = 0, longest = 0, twin:number|undefined;
    for (let j=0;j<3;j++) {
      const a=point(t,j), b=point(t,j+1);
      const other = neighbours.get(edge(b,a));
      const joined = other!==undefined && rejected.has(other-other%3);
      if ((joined && twin===undefined) || ((twin!==undefined)===joined && length(a,b)>longest)) {
        side=j;
        longest=length(a,b);
        twin=joined ? other : undefined;
      }
    }
    const a=point(t,side), b=point(t,side+1);
    const points=[a,b,point(t,side+2)];
    if (twin!==undefined) {
      rejected.delete(twin-twin%3);
      points.push(point(twin-twin%3,twin%3+2));
    }
    const coords=[0,0,longest,0];
    for (const i of points.slice(2)) {
      let x=0, height2=0;
      for (let k=0;k<3;k++) x+=(p[i*3+k]!-p[a*3+k]!)*(p[b*3+k]!-p[a*3+k]!)/longest;
      for (let k=0;k<3;k++) height2+=(p[i*3+k]!-p[a*3+k]!-x*(p[b*3+k]!-p[a*3+k]!)/longest)**2;
      coords.push(x,(coords.length===4 ? 1 : -1)*Math.sqrt(height2));
    }
    const left=Math.min(0,coords[4]!,coords[6]??0), bottom=coords[7]??0;
    yield {
      source:points.map(i=>source[i]!),
      index:points.length===3 ? [0,1,2] : [0,1,2,1,0,3],
      uv:coords.map((v,i)=>v-(i%2 ? bottom : left)),
      width:Math.max(longest,coords[4]!,coords[6]??0)-left,
      height:coords[5]!-bottom
    };
  }
}
