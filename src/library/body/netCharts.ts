import type { Net } from '../face/Net';
import { clamp, cross, length, sub } from '../vec';
import { ZONE, type MeshDraft, type Role, type Vertex, type Zone } from './MeshDraft';

/** Project each triangle along its strongest axis, keeping smooth normals across chart boundaries. */
export function netCharts(draft: MeshDraft, net: Net, role: Role, zone: Zone, vertex: (i: number) => Vertex, piece?: number): void {
  const groups = Array.from({ length: 6 }, (): number[] => []);
  const normals = net.normals();
  const { triangles, points } = net;
  for (let t = 0; t < triangles.length; t += 3) {
    const a = triangles[t]!, b = triangles[t+1]!, c = triangles[t+2]!;
    const n = cross(sub(points[b]!, points[a]!), sub(points[c]!, points[a]!));
    if (length(n) < 1e-10) continue;
    const axis = Math.abs(n[0]) > Math.abs(n[1]) ? 0 : 1;
    const k = Math.abs(n[axis]) > Math.abs(n[2]) ? axis : 2;
    groups[2*k + Number(n[k] < 0)]!.push(a,b,c);
  }
  groups.forEach((indices, group) => {
    if (!indices.length) return;
    const start = draft.vertices;
    const used = new Map<number, number>();
    const u = (Math.floor(group/2)+1)%3, v = (u+1)%3;
    let left = Infinity, bottom = Infinity, right = -Infinity, top = -Infinity;
    for (const i of indices) {
      let id = used.get(i);
      if (id === undefined) {
        id = draft.vertices;
        used.set(i,id);
        const { p, w, shade = 1, flush = 0, edge = 0 } = vertex(i);
        draft.position.push(...p);
        draft.normal.push(...normals[i]!);
        draft.skin(w);
        draft.traits.push(ZONE[zone],clamp(shade),clamp(flush),clamp(edge));
        const x = p[u]!, y = p[v]!;
        left = Math.min(left,x);
        bottom = Math.min(bottom,y);
        right = Math.max(right,x);
        top = Math.max(top,y);
        draft.uv.push(x,y);
      }
      draft.index.push(id);
    }
    for (let i = start; i < draft.vertices; i++) {
      draft.uv[i*2]! -= left;
      draft.uv[i*2+1]! -= bottom;
    }
    draft.charts.push({ start, count: used.size, role, width: right-left, height: top-bottom,
      ...(piece === undefined ? {} : { portrait: { piece, points: [...used.keys()] } }) });
  });
}
