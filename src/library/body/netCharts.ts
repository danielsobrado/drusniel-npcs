import { relaxUV } from './relaxUV';
import type { Net } from '../face/Net';
import { clamp, cross, length, sub } from '../vec';
import { ZONE, type MeshDraft, type Role, type Vertex, type Zone } from './MeshDraft';

interface Corner { point: number; u: number; v: number }

/** Duplicate only seam and polar corners. Smoothing and expressions use the unsplit point IDs. */
export function netCharts(draft: MeshDraft, net: Net, role: Role, zone: Zone, vertex: (i: number) => Vertex, scale: number, piece?: number): void {
  const groups = new Map<number,Corner[]>();
  const normals = net.normals();
  const { triangles, points, layout } = net;
  for (let t=0;t<triangles.length;t+=3) {
    const a=triangles[t]!, b=triangles[t+1]!, c=triangles[t+2]!;
    if (length(cross(sub(points[b]!,points[a]!),sub(points[c]!,points[a]!))) < 1e-10) continue;
    const { period, island } = layout[a]!;
    const corners = [a,b,c].map(point => ({ point, u:layout[point]!.u, v:layout[point]!.v }));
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
  for (const corners of groups.values()) {
    const start = draft.vertices, first = draft.index.length;
    const used = new Map<string, number>();
    const source: number[] = [];
    let left = Infinity, bottom = Infinity, right = -Infinity, top = -Infinity;
    for (const {point:i,u,v} of corners) {
      const key = i+'/'+u;
      let id = used.get(key);
      if (id === undefined) {
        id = draft.vertices;
        used.set(key,id);
        source.push(i);
        const { p,w,shade=1,flush=0,edge=0 } = vertex(i);
        draft.position.push(...p);
        draft.normal.push(...normals[i]!);
        draft.skin(w);
        draft.traits.push(ZONE[zone],clamp(shade),clamp(flush),clamp(edge));
        const x=u*scale, y=v*scale;
        left=Math.min(left,x);
        bottom=Math.min(bottom,y);
        right=Math.max(right,x);
        top=Math.max(top,y);
        draft.uv.push(x,y);
      }
      draft.index.push(id);
    }
    for (let i=start;i<draft.vertices;i++) {
      draft.uv[i*2]! -= left;
      draft.uv[i*2+1]! -= bottom;
    }
    if (role === "face") relaxUV(draft,start,first);
    draft.charts.push({ start, count:used.size, role, width:right-left, height:top-bottom,
      ...(piece === undefined ? {} : { portrait: { piece, points:source } }) });
  }
}
