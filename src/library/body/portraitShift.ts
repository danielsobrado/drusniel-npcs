import { poseBust } from '../face/Bust';
import { eyePose } from '../face/eyes';
import { Net } from '../face/Net';
import { portraitOf } from '../face/portrait';
import type { NpcDna } from '../NpcDna';
import type { NpcMesh } from '../NpcMesh';
import { length, scale, sub, type Vec3 } from '../vec';
import type { FaceShift, NpcMood } from './faceField';
import { resolveHeadLandmarks } from './landmarks';

/** Morph only soft tissue. The jaw and eyeballs have their own joints. */
export function portraitShift(dna: NpcDna, mesh: Pick<NpcMesh,'position'|'normal'> & Partial<Pick<NpcMesh,'charts'>>, mood: NpcMood | 'blink'): FaceShift {
  const vertices: number[] = [], position: number[] = [], normal: number[] = [];
  if (mood !== 'calm' && mesh.charts?.some(c => c.portrait)) {
    const { raw, rest } = portraitOf(dna);
    const moves = { [mood]: 1 };
    const pose = poseBust(raw,moves);
    const { head, frame } = resolveHeadLandmarks(dna);
    const normals = new Map<number,Vec3[]>();
    const brow = eyePose(raw.form,[],moves);
    const xyz = (list: Float32Array, id: number): Vec3 => [list[id*3]!, list[id*3+1]!, list[id*3+2]!];
    const record = (id: number, by: Vec3, n: Vec3) => {
      if (length(by) < 1e-7 && length(n) < 1e-5) return;
      vertices.push(id);
      position.push(...scale(by,frame.headHeight));
      normal.push(...n);
    };
    for (const { start, count, portrait, role } of mesh.charts) {
      if (portrait) {
        const { piece, points } = portrait;
        const before = rest.parts[piece]!.net, after = pose.parts[piece]!.net;
        if (!normals.has(piece)) normals.set(piece,after.normals());
        const turned = normals.get(piece)!;
        points.forEach((i,j) => record(start+j,sub(after.points[i]!,before.points[i]!),sub(turned[i]!,xyz(mesh.normal,start+j))));
      } else if (role === 'brow' && mood !== 'blink') {
        const net = new Net();
        const roots = Array.from({ length: count },(_,i) => head.local(xyz(mesh.position,start+i)));
        net.points.push(...roots);
        brow.skin(net);
        roots.forEach((p,i) => record(start+i,sub(net.points[i]!,p),[0,0,0]));
      }
    }
  }
  return { vertices: Uint32Array.from(vertices), position: Float32Array.from(position), normal: Float32Array.from(normal) };
}
