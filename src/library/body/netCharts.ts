import { developFolds } from './uvSlivers';
import { unwrapPatch, type Corner } from './uvPatch';
import type { Net } from '../face/Net';
import { clamp, cross, length, sub } from '../vec';
import { ZONE, type MeshDraft, type Role, type Vertex, type Zone } from './MeshDraft';

/** Duplicate only seam and polar corners. Smoothing and expressions use the unsplit point IDs. */
export function netCharts(draft: MeshDraft, net: Net, role: Role, zone: Zone, vertex: (i: number) => Vertex, scale: number, piece?: number): void {
  const groups = new Map<number,Corner[]>();
  const normals = net.normals();
  const { triangles, points, layout } = net;
  for (let t=0;t<triangles.length;t+=3) {
    const a=triangles[t]!, b=triangles[t+1]!, c=triangles[t+2]!;
    if (length(cross(sub(points[b]!,points[a]!),sub(points[c]!,points[a]!))) < 1e-10) continue;
    if (net.reverse[a] && net.reverse[b] && net.reverse[c]) {
      if (!groups.has(-1)) groups.set(-1,[]);
      for (const point of [a,b,c]) {
        const [u,v] = net.reverse[point]!;
        groups.get(-1)!.push({point,u,v});
      }
      continue;
    }
    const collar = net.collar[a] !== undefined && net.collar[b] !== undefined && net.collar[c] !== undefined;
    const { period } = layout[a]!;
    const island = collar ? -2 : layout[a]!.island;
    const corners = [a,b,c].map(point => ({ point, u:collar ? net.collar[point]! : layout[point]!.u, v:layout[point]!.v }));
    if (!period) {
      if (!groups.has(island)) groups.set(island,[]);
      groups.get(island)!.push(...corners);
      continue;
    }
    const regular = corners.filter(p => p.v>=0);
    const right = Math.max(...regular.map(p=>p.u));
    for (const p of regular) if (right-p.u > period/2) p.u += period;
    const pole = corners.find(p=>p.v<0);
    if (pole) {
      const [x,y] = regular as [Corner,Corner];
      pole.u = (x.u+y.u)/2;
      pole.v = x.v + (x.v === 0 ? -1 : 1)*Math.abs(x.u-y.u);
    }
    if (!groups.has(island)) groups.set(island,[]);
    groups.get(island)!.push(...corners);
  }
  const vertices = new Map<number,Vertex>();
  const sample = (point:number) => {
    if (!vertices.has(point)) vertices.set(point,vertex(point));
    return vertices.get(point)!;
  };
  for (const [group,corners] of [...groups].sort(([a],[b]) => Number(a<0)-Number(b<0))) {
    const split = group === -2 || role === 'teeth' || role === 'tusk' || role === 'mouth';
    const patches = unwrapPatch(corners,sample,scale,role !== 'eye',split);
    for (const patch of patches) for (const {source,uv,index,width,height} of developFolds(patch)) {
      const start = draft.vertices;
      for (const point of source) {
        const { p,w,shade=1,flush=0,edge=0 } = sample(point);
        draft.position.push(...p);
        draft.normal.push(...normals[point]!);
        draft.skin(w);
        draft.traits.push(ZONE[zone],clamp(shade),clamp(flush),clamp(edge));
      }
      for (const value of uv) draft.uv.push(value);
      for (const id of index) draft.index.push(start+id);
      draft.charts.push({ start, count:source.length, role, width, height,
        ...(piece === undefined ? {} : { portrait: { piece, points:source } }) });
    }
  }
}
