import { poseBust } from '../face/Bust';
import { eyePose } from '../face/eyes';
import type { FaceMoves } from '../face/moves';
import { Net } from '../face/Net';
import { portraitOf } from '../face/portrait';
import type { NpcDna } from '../NpcDna';
import type { NpcMesh } from '../NpcMesh';
import { add, length, scale, sub, type Vec3 } from '../vec';
import type { FaceShift, NpcMood } from './faceField';
import { resolveHeadLandmarks } from './landmarks';

export type PortraitCombo = 'openRound' | 'gazeUp' | 'gazeDown';

function diffBust(
  dna: NpcDna,
  mesh: Pick<NpcMesh, 'position' | 'normal'> & Partial<Pick<NpcMesh, 'charts'>>,
  moves: FaceMoves,
  includeBrow: boolean
): FaceShift {
  const vertices: number[] = [], position: number[] = [], normal: number[] = [];
  if (mesh.charts?.some(c => c.portrait)) {
    const { raw, rest } = portraitOf(dna);
    const pose = poseBust(raw, moves);
    const { head, frame } = resolveHeadLandmarks(dna);
    const normals = new Map<number, Vec3[]>();
    const brow = eyePose(raw.form, [], moves);
    const xyz = (list: Float32Array, id: number): Vec3 => [list[id * 3]!, list[id * 3 + 1]!, list[id * 3 + 2]!];
    const record = (id: number, by: Vec3, n: Vec3) => {
      if (length(by) < 1e-7 && length(n) < 1e-5) return;
      vertices.push(id);
      position.push(...scale(by, frame.headHeight));
      normal.push(...n);
    };
    for (const { start, count, portrait, role } of mesh.charts) {
      if (portrait) {
        const { piece, points } = portrait;
        const before = rest.parts[piece]!.net, after = pose.parts[piece]!.net;
        if (!normals.has(piece)) normals.set(piece, after.normals());
        const turned = normals.get(piece)!;
        points.forEach((i, j) => record(start + j, sub(after.points[i]!, before.points[i]!), sub(turned[i]!, xyz(mesh.normal, start + j))));
      } else if (role === 'brow' && includeBrow) {
        const net = new Net();
        const roots = Array.from({ length: count }, (_, i) => head.local(xyz(mesh.position, start + i)));
        net.points.push(...roots);
        brow.skin(net);
        roots.forEach((p, i) => record(start + i, sub(net.points[i]!, p), [0, 0, 0]));
      }
    }
  }
  return { vertices: Uint32Array.from(vertices), position: Float32Array.from(position), normal: Float32Array.from(normal) };
}

/** Morph only soft tissue. The jaw and eyeballs have their own joints. */
export function portraitShift(dna: NpcDna, mesh: Pick<NpcMesh,'position'|'normal'> & Partial<Pick<NpcMesh,'charts'>>, mood: NpcMood | 'blink'): FaceShift {
  if (mood === 'calm') return { vertices: new Uint32Array(0), position: new Float32Array(0), normal: new Float32Array(0) };
  return diffBust(dna, mesh, { [mood]: 1 }, mood !== 'blink');
}

/**
 * Rig-Logic-style coupled portrait combo & gaze-follow shifts:
 * - `openRound`: non-linear delta `pose(open+round) - pose(open) - pose(round) + rest` (restores O-mouth funnel & tusk yield).
 * - `gazeUp` / `gazeDown`: eyeball-pitch eyelid tracking on portrait lids.
 */
export function portraitComboShift(dna: NpcDna, mesh: Pick<NpcMesh, 'position' | 'normal'> & Partial<Pick<NpcMesh, 'charts'>>, combo: PortraitCombo): FaceShift {
  if (!mesh.charts?.some(c => c.portrait)) {
    return { vertices: new Uint32Array(0), position: new Float32Array(0), normal: new Float32Array(0) };
  }
  if (combo === 'gazeUp') return diffBust(dna, mesh, { gaze: [0, 0.45] }, false);
  if (combo === 'gazeDown') return diffBust(dna, mesh, { gaze: [0, -0.45] }, false);
  const { raw, rest } = portraitOf(dna);
  const { frame } = resolveHeadLandmarks(dna);
  const both = poseBust(raw, { open: 1, round: 1 });
  const onlyOpen = poseBust(raw, { open: 1 });
  const onlyRound = poseBust(raw, { round: 1 });
  const vertices: number[] = [], position: number[] = [], normal: number[] = [];
  for (const { start, portrait } of mesh.charts) {
    if (!portrait) continue;
    const { piece, points } = portrait;
    const p0 = rest.parts[piece]!.net.points;
    const pB = both.parts[piece]!.net.points;
    const pO = onlyOpen.parts[piece]!.net.points;
    const pR = onlyRound.parts[piece]!.net.points;
    const n0 = rest.parts[piece]!.net.normals();
    const nB = both.parts[piece]!.net.normals();
    const nO = onlyOpen.parts[piece]!.net.normals();
    const nR = onlyRound.parts[piece]!.net.normals();
    points.forEach((i, j) => {
      const dp = add(sub(sub(pB[i]!, pO[i]!), pR[i]!), p0[i]!);
      const dn = add(sub(sub(nB[i]!, nO[i]!), nR[i]!), n0[i]!);
      if (length(dp) < 1e-7 && length(dn) < 1e-5) return;
      vertices.push(start + j);
      position.push(...scale(dp, frame.headHeight));
      normal.push(...dn);
    });
  }
  return { vertices: Uint32Array.from(vertices), position: Float32Array.from(position), normal: Float32Array.from(normal) };
}
