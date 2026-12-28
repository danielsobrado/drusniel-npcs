import type { NpcMesh } from '../NpcMesh';
import type { FaceShift } from '../body/faceField';

/** Area-weight the moving triangles and their one-ring neighbours. Preserve split edges. */
export function normalPatch(mesh: NpcMesh, shifts: Iterable<FaceShift>) {
  const active = new Set<number>();
  for (const shift of shifts) for (const vertex of shift.vertices) active.add(vertex);
  const border = new Set(active);
  const { index } = mesh;
  for (let i=0;i<index.length;i+=3) {
    const a=index[i]!, b=index[i+1]!, c=index[i+2]!;
    if (active.has(a) || active.has(b) || active.has(c)) border.add(a).add(b).add(c);
  }
  const triangles: number[] = [];
  for (let i=0;i<index.length;i+=3) {
    const a=index[i]!, b=index[i+1]!, c=index[i+2]!;
    if (border.has(a) || border.has(b) || border.has(c)) triangles.push(a*3,b*3,c*3);
  }
  const offsets = Array.from(border,i=>3*i).sort((a,b)=>a-b);
  const sums = new Float32Array(mesh.position.length);
  return (p: ArrayLike<number>, n: Float32Array, rest: boolean) => {
    if (!rest) sums.fill(0);
    for (let i=0;!rest && i<triangles.length;i+=3) {
      const a=triangles[i]!, b=triangles[i+1]!, c=triangles[i+2]!;
      const x=p[b]!-p[a]!, y=p[b+1]!-p[a+1]!, z=p[b+2]!-p[a+2]!;
      const u=p[c]!-p[a]!, v=p[c+1]!-p[a+1]!, w=p[c+2]!-p[a+2]!;
      for (let k=i;k<i+3;k++) {
        const j=triangles[k]!;
        sums[j]!+=y*w-z*v;
        sums[j+1]!+=z*u-x*w;
        sums[j+2]!+=x*v-y*u;
      }
    }
    for (const i of offsets) {
      const size=Math.hypot(sums[i]!,sums[i+1]!,sums[i+2]!);
      for (let k=i;k<i+3;k++) n[k]=!rest && size>1e-12 ? sums[k]!/size : mesh.normal[k]!;
    }
    return [offsets[0]!/3,offsets[offsets.length-1]!/3] as const;
  };
}
